<script setup lang="ts">
// The instructor's "documents" tab in a student's file: the student's encrypted files, and the
// documents sent for a remote signature (send from a template, withdraw while unsigned, view and
// print once signed).
import { computed, ref, watch } from 'vue'
import { ChevronLeft, Clock, FilePenLine, Send, Undo2 } from '@lucide/vue'
import { LOCALES, LOCALE_NAMES, labels, locale, t, type Locale } from '@/i18n'
import type { Student } from '@/lib/supabase'
import { listSignRequests, sendSignRequest, withdrawSignRequest, type SignRequest, type SignTemplate } from '@/lib/platform'
import { SIGN_TEMPLATES, buildTemplate } from '@/lib/signTemplates'
import { humanError } from '@/lib/errors'
import { formatDate } from '@/lib/time'
import { invalidate, useAsync } from '@/composables/useAsync'
import { useToast } from '@/composables/useToast'
import { useAuthStore } from '@/stores/auth'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import SegTabs from '@/components/ui/SegTabs.vue'
import Spinner from '@/components/ui/Spinner.vue'
import TextField from '@/components/ui/TextField.vue'
import DocumentFiles from './DocumentFiles.vue'
import SignedDocument from './SignedDocument.vue'

const props = defineProps<{ student: Student }>()

const auth = useAuthStore()
const toast = useToast()
const TEMPLATES = labels('docs.templates', SIGN_TEMPLATES)

const instructorId = computed(() => auth.instructor?.id ?? props.student.instructor_id)
const signKey = computed(() => `docs:sign:${props.student.id}`)
const { data: requests, error, loading } = useAsync(() => signKey.value, () => listSignRequests(props.student.id))
watch(error, (e) => { if (e) toast.error(humanError(e)) })

const pendingCount = computed(() => (requests.value ?? []).filter((r) => !r.signed_at).length)

// ---- compose
const composeOpen = ref(false)
const template = ref<SignTemplate>('health')
const lang = ref<Locale>(locale.value)
const title = ref('')
const body = ref('')
const sending = ref(false)
const langTabs = computed(() => LOCALES.map((l) => ({ key: l, label: LOCALE_NAMES[l] })))

function fill() {
  const i = auth.instructor
  const built = buildTemplate(template.value, lang.value, {
    studentName: props.student.full_name,
    instructorName: auth.profile?.full_name ?? '',
    businessName: i?.business_name,
    category: props.student.licence_category,
    lessonPrice: Number(props.student.lesson_price ?? i?.lesson_price ?? 0),
    lessonMinutes: i?.lesson_minutes ?? 40,
    testPrice: Number(i?.test_price ?? 0),
    cancelHours: i?.cancel_notice_hours ?? 24,
  })
  title.value = built.title
  body.value = built.body
}
function startCompose() {
  template.value = 'health'
  lang.value = locale.value
  fill()
  composeOpen.value = true
}
watch([template, lang], () => { if (composeOpen.value) fill() })

const canSend = computed(() => title.value.trim().length > 0 && title.value.trim().length <= 120 && body.value.trim().length > 0 && body.value.length <= 20000)
async function send() {
  if (!canSend.value) return
  sending.value = true
  try {
    await sendSignRequest({ instructorId: instructorId.value, studentId: props.student.id, template: template.value, title: title.value.trim(), body: body.value.trim() })
    composeOpen.value = false
    toast.success(t('docs.sign.sent'))
    invalidate('docs:sign:')
  } catch (e) { toast.error(humanError(e)) } finally { sending.value = false }
}

// ---- view / withdraw
const viewing = ref<SignRequest | null>(null)
const withdrawing = ref<SignRequest | null>(null)
const withdrawBusy = ref(false)
async function confirmWithdraw() {
  const r = withdrawing.value
  if (!r) return
  withdrawBusy.value = true
  try {
    await withdrawSignRequest(r.id)
    withdrawing.value = null
    viewing.value = null
    toast.success(t('docs.sign.withdrawn'))
    invalidate('docs:sign:')
  } catch (e) { toast.error(humanError(e)) } finally { withdrawBusy.value = false }
}
</script>

<template>
  <div class="grid gap-8" data-testid="student-documents">
    <!-- Signatures first: they are what the instructor acts on. -->
    <section data-testid="sign-requests">
      <div class="mb-3 flex items-center gap-2">
        <h2 class="h2 min-w-0 flex-1">
          {{ t('docs.sign.heading') }}
          <span v-if="pendingCount" class="tag tag-plate num ms-1 align-middle">{{ pendingCount }}</span>
        </h2>
        <button type="button" class="btn btn-plate btn-sm shrink-0" data-testid="sign-new" @click="startCompose">
          <FilePenLine :size="16" />{{ t('docs.sign.new') }}
        </button>
      </div>

      <div v-if="loading" class="card grid gap-3 p-4" aria-busy="true">
        <div v-for="i in 2" :key="i" class="grid gap-1.5"><div class="skeleton h-4 w-1/2" /><div class="skeleton h-3 w-1/4" /></div>
      </div>

      <div v-else-if="requests?.length" class="card stagger overflow-hidden">
        <button v-for="r in requests" :key="r.id" type="button" class="row w-full text-start" data-testid="sign-request-row" @click="viewing = r">
          <span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl" :class="r.signed_at ? 'bg-brand-100 text-brand-700' : 'bg-amber-100 text-amber'">
            <FilePenLine v-if="r.signed_at" :size="19" /><Clock v-else :size="19" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="clamp-2 block font-semibold leading-snug" dir="auto">{{ r.title }}</span>
            <span class="mt-0.5 block text-xs text-muted">
              <template v-if="r.signed_at">{{ t('docs.sign.signedOn', { date: formatDate(r.signed_at) }) }}</template>
              <template v-else>{{ t('docs.sign.sentOn', { date: formatDate(r.created_at) }) }}</template>
            </span>
          </span>
          <span class="tag" :class="r.signed_at ? 'tag-brand' : 'tag-amber'">{{ r.signed_at ? t('docs.sign.signed') : t('docs.sign.pending') }}</span>
          <ChevronLeft :size="18" class="dir-icon shrink-0 text-muted" />
        </button>
      </div>

      <div v-else class="card">
        <EmptyState :title="t('docs.sign.empty')" :text="t('docs.sign.emptyText')">
          <button type="button" class="btn btn-secondary" @click="startCompose"><FilePenLine :size="16" />{{ t('docs.sign.new') }}</button>
        </EmptyState>
      </div>
    </section>

    <DocumentFiles :instructor-id="instructorId" :student-id="student.id" role="instructor" />

    <!-- Compose -->
    <BottomSheet :open="composeOpen" :title="t('docs.compose.title')" @close="composeOpen = false">
      <form class="sheet-scroll -mx-5 grid gap-4 px-5" @submit.prevent="send">
        <fieldset class="field">
          <legend class="field-label mb-1.5">{{ t('docs.compose.template') }}</legend>
          <div class="grid grid-cols-2 gap-2">
            <button
              v-for="k in SIGN_TEMPLATES" :key="k" type="button" class="chip text-sm" :aria-pressed="template === k"
              :data-testid="`sign-template-${k}`" @click="template = k"
            >
              {{ TEMPLATES[k] }}
            </button>
          </div>
        </fieldset>
        <div class="field">
          <span class="field-label">{{ t('docs.compose.language') }}</span>
          <SegTabs v-model="lang" :tabs="langTabs" />
        </div>
        <TextField v-model="title" :label="t('docs.compose.docTitle')" :placeholder="t('docs.compose.titlePlaceholder')" />
        <div class="field">
          <label for="sign-body" class="field-label">{{ t('docs.compose.body') }}</label>
          <textarea
            id="sign-body" v-model="body" class="input body" rows="10" :dir="lang === 'ru' ? 'ltr' : 'rtl'"
            :placeholder="t('docs.compose.bodyPlaceholder')" data-testid="sign-body"
          />
          <p class="field-hint">{{ t('docs.compose.bodyHint') }}</p>
        </div>
        <p class="text-xs leading-relaxed text-muted">{{ t('docs.compose.disclaimer') }}</p>
        <div class="sticky bottom-0 -mx-5 bg-surface px-5 pb-1 pt-2">
          <button type="submit" class="btn btn-plate btn-lg btn-block" :disabled="!canSend || sending" data-testid="sign-send">
            <Spinner v-if="sending" />
            <template v-else><Send :size="18" />{{ t('docs.compose.send') }}</template>
          </button>
        </div>
      </form>
    </BottomSheet>

    <!-- View one request -->
    <BottomSheet :open="!!viewing" :title="viewing?.signed_at ? t('docs.sign.signed') : t('docs.sign.pending')" @close="viewing = null">
      <div v-if="viewing" class="sheet-scroll -mx-5 px-5">
        <SignedDocument v-if="viewing.signed_at" :req="viewing" />
        <div v-else class="grid gap-4">
          <p class="flex items-center gap-2 text-sm text-ink-2">
            <Clock :size="16" class="shrink-0 text-amber" />{{ t('docs.sign.waiting', { date: formatDate(viewing.created_at) }) }}
          </p>
          <div class="card p-5">
            <h3 class="h2 mb-3" dir="auto">{{ viewing.title }}</h3>
            <div class="doc text-[0.9375rem] leading-relaxed text-ink-2" dir="auto">{{ viewing.body }}</div>
          </div>
          <button type="button" class="btn btn-danger btn-block" data-testid="sign-withdraw" @click="withdrawing = viewing; viewing = null">
            <Undo2 :size="18" />{{ t('docs.sign.withdraw') }}
          </button>
        </div>
      </div>
    </BottomSheet>

    <ConfirmSheet
      :open="!!withdrawing" :title="t('docs.sign.withdrawTitle')" :text="withdrawing ? t('docs.sign.withdrawText', { title: withdrawing.title }) : ''"
      :confirm-label="t('docs.sign.withdraw')" danger :busy="withdrawBusy" @close="withdrawing = null" @confirm="confirmWithdraw"
    />
  </div>
</template>

<style scoped>
.sheet-scroll { max-height: min(78dvh, 46rem); overflow-y: auto; overscroll-behavior: contain; }
.body { min-height: 14rem; padding-block: 0.75rem; line-height: 1.6; resize: vertical; }
.doc { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
