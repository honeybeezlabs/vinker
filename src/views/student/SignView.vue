<script setup lang="ts">
// Sign one document: read the whole text, type the full name, draw the signature, confirm.
// The hash of exactly this text goes with the signature. Signed and missing documents get their
// own states, so an old notification link never lands on a broken screen.
import { computed, onMounted, ref, useId, watch, watchEffect } from 'vue'
import { CircleCheck, FileQuestion, FilePenLine, PenLine } from '@lucide/vue'
import { useRoute } from 'vue-router'
import { t } from '@/i18n'
import { getSignRequest, signDocument } from '@/lib/platform'
import { errorCode, humanError } from '@/lib/errors'
import { formatDate } from '@/lib/time'
import { invalidate, useAsync } from '@/composables/useAsync'
import { useStudentContext } from '@/composables/useStudentContext'
import { useToast } from '@/composables/useToast'
import TopBar from '@/components/ui/TopBar.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Spinner from '@/components/ui/Spinner.vue'
import TextField from '@/components/ui/TextField.vue'
import SignaturePad from '@/components/platform/SignaturePad.vue'
import SignedDocument from '@/components/platform/SignedDocument.vue'

const route = useRoute()
const toast = useToast()
const { instructor, ensure } = useStudentContext()
onMounted(() => { void ensure() })

const id = computed(() => String(route.params.id ?? ''))
const { data: req, error, loading, reload } = useAsync(() => `docs:req:${id.value}`, () => getSignRequest(id.value))
watch(error, (e) => { if (e) toast.error(humanError(e)) })

const name = ref('')
const nameError = ref<string | null>(null)
const agreed = ref(false)
const padEmpty = ref(true)
const padError = ref<string | null>(null)
const pad = ref<InstanceType<typeof SignaturePad> | null>(null)
const busy = ref(false)
const justSigned = ref(false)
const agreeId = useId()

const ready = computed(() => name.value.trim().length >= 2 && !padEmpty.value && agreed.value)

function onPad(empty: boolean) {
  padEmpty.value = empty
  if (!empty) padError.value = null
}

async function submit() {
  const r = req.value
  if (!r) return
  nameError.value = name.value.trim().length >= 2 ? null : humanError(new Error('hege:name_required'))
  const png = pad.value?.toPng() ?? null
  padError.value = png ? null : humanError(new Error('hege:signature_required'))
  if (nameError.value || padError.value || !agreed.value) return
  busy.value = true
  try {
    req.value = await signDocument(r, name.value.trim(), png!)
    justSigned.value = true
    toast.success(t('docs.signView.done'))
    invalidate('docs:')
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  } catch (e) {
    toast.error(humanError(e))
    if (errorCode(e) === 'already_signed' || errorCode(e) === 'hash_mismatch') void reload()
  } finally { busy.value = false }
}

watchEffect(() => { document.title = `${req.value?.title ?? t('docs.signView.title')} · ${t('common.appName')}` })
</script>

<template>
  <main class="screen" data-testid="sign-view">
    <TopBar :title="t('docs.signView.title')" back="/s/documents" />

    <!-- Loading -->
    <div v-if="loading" class="grid gap-4" aria-busy="true">
      <div class="card grid gap-3 p-5">
        <div class="skeleton h-6 w-2/3" />
        <div v-for="i in 6" :key="i" class="skeleton h-4" :class="i % 3 === 0 ? 'w-3/4' : 'w-full'" />
      </div>
      <div class="skeleton h-48 rounded-[1.25rem]" />
    </div>

    <!-- Missing: withdrawn, or not this student's -->
    <div v-else-if="!req" class="card" data-testid="sign-not-found">
      <EmptyState :title="t('docs.signView.notFound')" :text="t('docs.signView.notFoundText')">
        <RouterLink to="/s/documents" class="btn btn-secondary"><FileQuestion :size="16" />{{ t('docs.signView.backToDocs') }}</RouterLink>
      </EmptyState>
    </div>

    <!-- Already signed -->
    <div v-else-if="req.signed_at" class="grid gap-4" data-testid="sign-done">
      <div class="cockpit fade-up flex items-center gap-3 p-5" :class="{ pop: justSigned }">
        <span class="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand text-white"><CircleCheck :size="22" /></span>
        <div class="min-w-0">
          <p class="font-bold">{{ justSigned ? t('docs.signView.done') : t('docs.signView.already') }}</p>
          <p class="text-sm text-white/60">{{ t('docs.sign.signedOn', { date: formatDate(req.signed_at) }) }}</p>
        </div>
      </div>
      <SignedDocument class="fade-up-2" :req="req" />
      <RouterLink to="/s/documents" class="btn btn-ghost btn-block">{{ t('docs.signView.backToDocs') }}</RouterLink>
    </div>

    <!-- Read, name, sign -->
    <form v-else class="grid gap-6" novalidate @submit.prevent="submit">
      <section class="fade-up">
        <p class="eyebrow mb-2 flex items-center gap-1.5">
          <FilePenLine :size="14" />
          <span v-if="instructor">{{ t('docs.signView.from', { name: instructor.full_name }) }}</span>
          <span v-else>{{ t('docs.sign.sentOn', { date: formatDate(req.created_at) }) }}</span>
        </p>
        <article class="card p-5" data-testid="sign-text">
          <h2 class="h2 mb-3" dir="auto">{{ req.title }}</h2>
          <div class="doc text-[0.9375rem] leading-relaxed text-ink-2" dir="auto">{{ req.body }}</div>
        </article>
      </section>

      <section class="fade-up-2 grid gap-4">
        <TextField
          v-model="name" :label="t('docs.signView.nameLabel')" :placeholder="t('docs.signView.namePlaceholder')"
          autocomplete="name" :error="nameError" name="signer-name"
        />
        <div class="field">
          <span class="field-label flex items-center gap-1.5"><PenLine :size="15" />{{ t('docs.signView.draw') }}</span>
          <SignaturePad ref="pad" @change="onPad" />
          <p v-if="padError" class="field-error">{{ padError }}</p>
        </div>
        <label :for="agreeId" class="agree flex cursor-pointer items-start gap-3 rounded-2xl p-4">
          <input :id="agreeId" v-model="agreed" type="checkbox" class="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-ink)]" data-testid="sign-agree" />
          <span class="text-sm leading-relaxed">{{ t('docs.signView.agree') }}</span>
        </label>
      </section>

      <div class="fade-up-3">
        <button type="submit" class="btn btn-plate btn-lg btn-block" :disabled="!ready || busy" data-testid="sign-submit">
          <Spinner v-if="busy" />
          <template v-else><FilePenLine :size="18" />{{ t('docs.signView.submit') }}</template>
        </button>
        <p class="mt-2 text-center text-xs text-muted">{{ t('docs.signView.final') }}</p>
      </div>
    </form>
  </main>
</template>

<style scoped>
.doc { white-space: pre-wrap; overflow-wrap: anywhere; }
.agree { background: var(--color-surface); box-shadow: 0 0 0 1px var(--color-line); }
</style>
