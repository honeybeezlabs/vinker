<script setup lang="ts">
// A ready message to one student in one tap: pick what to say (the likely one is first and
// chosen), check the text in the student's language, send in the app, on WhatsApp, or both.
import { computed, ref, watch } from 'vue'
import { CircleCheck, MessageCircle, Send } from '@lucide/vue'
import { LOCALE_NAMES, isRtl, t } from '@/i18n'
import { humanError } from '@/lib/errors'
import { whatsappHref } from '@/lib/phone'
import { QUICK_LANGS, firstName, quickMessage, rankTemplates, type QuickContext, type QuickLang, type TemplateKey } from '@/lib/quickMessages'
import { loadQuickData, markReminderSent, recipientLanguage, sendInApp, toQuickLesson, type QuickData } from '@/lib/quickData'
import { invalidate } from '@/composables/useAsync'
import { useToast } from '@/composables/useToast'
import { haptics } from '@/composables/useHaptics'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import Spinner from '@/components/ui/Spinner.vue'

export type QuickSheetLesson = {
  id: string
  starts_at: string
  kind: string
  pickup_location: string | null
  summary?: string | null
  status?: string
  vehicle?: { name: string } | null
}
type Channel = 'app' | 'whatsapp'

const props = defineProps<{
  open: boolean
  student: { id: string; full_name?: string | null } | null
  lesson?: QuickSheetLesson | null
  context?: QuickContext | null
  /** What the student owes, when the caller already knows (the sheet also checks). */
  amount?: number | null
}>()
const emit = defineEmits<{ close: []; sent: [info: { template: TemplateKey; channels: Channel[]; lessonId: string | null }] }>()
const toast = useToast()

const data = ref<QuickData | null>(null)
const loading = ref(false)
const failed = ref(false)
const template = ref<TemplateKey>('free')
const lang = ref<QuickLang>('he')
const minutes = ref(10)
const text = ref('')
const busy = ref(false)
const done = ref<{ channels: Channel[]; reminderMarked: boolean } | null>(null)
const MINUTES = [5, 10, 15, 20, 30]

const name = computed(() => data.value?.recipient.full_name ?? props.student?.full_name ?? '')
const first = computed(() => firstName(name.value))
const autoLang = computed<QuickLang>(() => (data.value ? recipientLanguage(data.value.recipient) : 'he'))
const joined = computed(() => !!data.value?.recipient.profile_id)
const phone = computed(() => data.value?.recipient.phone ?? null)
const debt = computed(() => data.value?.debt || Number(props.amount ?? 0) || 0)

// The lesson a reminder or a good-luck message is about, and the one whose summary goes out.
const now = () => new Date()
const upcomingLesson = computed<QuickSheetLesson | null>(() => {
  const l = props.lesson
  if (l && new Date(l.starts_at) > now() && (l.status ?? 'scheduled') === 'scheduled') return l
  return data.value?.nextLesson ?? null
})
const summaryLesson = computed<QuickSheetLesson | null>(() => {
  const l = props.lesson
  if (l?.summary?.trim()) return l
  return data.value?.lastSummary ?? null
})
const ranked = computed(() => rankTemplates({
  debt: debt.value,
  lesson: upcomingLesson.value ? toQuickLesson(upcomingLesson.value) : null,
  hasSummary: !!summaryLesson.value?.summary?.trim(),
  context: props.context ?? null,
}))

const generated = computed(() => {
  const d = data.value
  if (!d) return ''
  const pickup = d.recipient.pickup_location
  const forTemplate = template.value === 'summary' ? summaryLesson.value : upcomingLesson.value
  return quickMessage(template.value, lang.value, {
    studentName: d.recipient.full_name,
    instructorName: d.instructorName,
    amount: template.value === 'payment' ? debt.value : null,
    lesson: forTemplate ? toQuickLesson(forTemplate, pickup) : null,
    summary: summaryLesson.value?.summary ?? null,
    minutes: minutes.value,
  })
})
// Picking a template, a language or a delay rewrites the text; typing in between edits it, and a
// background refresh of the screen behind never overwrites what was typed.
watch([template, lang, minutes], () => { text.value = generated.value })

async function load() {
  if (!props.student) return
  loading.value = true
  failed.value = false
  try {
    const d = await loadQuickData(props.student.id)
    data.value = d
    lang.value = recipientLanguage(d.recipient)
    template.value = ranked.value[0] ?? 'free'
    text.value = generated.value
  } catch (e) {
    failed.value = true
    toast.error(humanError(e))
  } finally {
    loading.value = false
  }
}
watch(() => (props.open && props.student ? props.student.id : null), (id) => {
  if (!id) return
  data.value = null
  done.value = null
  minutes.value = 10
  void load()
}, { immediate: true })

const body = computed(() => text.value.trim())
const waHref = computed(() => (phone.value && body.value ? whatsappHref(phone.value, body.value) : undefined))
const reminderLessonId = computed(() => (template.value === 'reminder' ? upcomingLesson.value?.id ?? null : null))

async function finish(channels: Channel[]) {
  let reminderMarked = false
  const lessonId = reminderLessonId.value
  if (lessonId) {
    try { await markReminderSent(lessonId); reminderMarked = true; invalidate('i:lessons') } catch (e) { toast.error(humanError(e)) }
  }
  if (props.student) invalidate(`i:student:${props.student.id}`)
  haptics.confirm()
  done.value = { channels, reminderMarked }
  emit('sent', { template: template.value, channels, lessonId })
}

async function sendApp(alsoWhatsapp = false) {
  if (!data.value || busy.value) return
  if (!body.value) { toast.error(t('quick.empty')); return }
  busy.value = true
  try {
    await sendInApp(data.value.recipient, body.value)
    await finish(alsoWhatsapp ? ['app', 'whatsapp'] : ['app'])
  } catch (e) {
    haptics.error()
    toast.error(humanError(e))
  } finally {
    busy.value = false
  }
}
// The link itself opens WhatsApp (a real tap, so no pop-up blocker); this records what happened.
function onWhatsapp(e: MouseEvent, both: boolean) {
  if (!body.value) { e.preventDefault(); toast.error(t('quick.empty')); return }
  if (both) void sendApp(true)
  else void finish(['whatsapp'])
}

function another() {
  done.value = null
  const next = ranked.value.find((k) => k !== template.value) ?? 'free'
  template.value = next
  text.value = generated.value
}
const sentText = computed(() => {
  const c = done.value?.channels ?? []
  if (c.length === 2) return t('quick.sent.both')
  return c[0] === 'app' ? t('quick.sent.app', { name: first.value }) : t('quick.sent.whatsapp')
})
const textDir = computed(() => (lang.value === 'ru' ? 'ltr' : 'rtl'))
</script>

<template>
  <BottomSheet :open="open && !!student" :title="t('quick.title', { name: first || name })" @close="emit('close')">
    <div class="grid max-h-[74dvh] gap-4 overflow-y-auto overscroll-contain pb-1" data-testid="quick-sheet">
      <!-- loading -->
      <div v-if="loading || (!data && !failed)" class="grid gap-3" aria-busy="true" :aria-label="t('quick.loading')">
        <div class="flex gap-2"><div class="skeleton h-10 w-28 rounded-[0.875rem]" /><div class="skeleton h-10 w-24 rounded-[0.875rem]" /><div class="skeleton h-10 w-20 rounded-[0.875rem]" /></div>
        <div class="skeleton h-32" />
        <div class="skeleton h-12 rounded-full" />
      </div>

      <!-- could not load -->
      <div v-else-if="failed || !data" class="grid justify-items-center gap-3 py-6 text-center">
        <p class="text-sm text-muted">{{ t('common.status.error') }}</p>
        <button type="button" class="btn btn-secondary btn-sm" @click="load">{{ t('common.actions.retry') }}</button>
      </div>

      <!-- sent -->
      <div v-else-if="done" class="fade-up grid justify-items-center gap-3 py-4 text-center" data-testid="quick-success" role="status">
        <span class="grid h-16 w-16 place-items-center rounded-full bg-brand-100 text-brand"><CircleCheck :size="34" :stroke-width="2.2" /></span>
        <p class="text-lg font-bold">{{ sentText }}</p>
        <p v-if="done.reminderMarked" class="max-w-xs text-sm text-muted">{{ t('quick.sent.reminderMarked') }}</p>
        <div class="mt-2 grid w-full grid-cols-2 gap-2">
          <button type="button" class="btn btn-secondary" @click="another">{{ t('quick.sent.another') }}</button>
          <button type="button" class="btn btn-primary" data-testid="quick-done" @click="emit('close')">{{ t('common.actions.done') }}</button>
        </div>
      </div>

      <!-- compose -->
      <template v-else>
        <div role="group" :aria-label="t('quick.templatesAria')" class="flex flex-wrap gap-2">
          <button
            v-for="k in ranked" :key="k" type="button" class="chip min-h-10 px-3 text-sm" :aria-pressed="template === k"
            :data-testid="`quick-template-${k}`" @click="template = k"
          >
{{ t(`quick.templates.${k}`) }}
</button>
        </div>

        <div v-if="template === 'late'" role="group" :aria-label="t('quick.minutesAria')" class="flex flex-wrap gap-2">
          <button v-for="m in MINUTES" :key="m" type="button" class="chip min-h-9 px-3 text-sm" :aria-pressed="minutes === m" @click="minutes = m">{{ t('quick.minutes', { count: m }) }}</button>
        </div>

        <div class="field">
          <label class="field-label" for="quick-text">{{ t('quick.textLabel') }} <span class="font-normal text-muted">· {{ t('quick.textHint') }}</span></label>
          <textarea id="quick-text" v-model="text" class="input min-h-36 resize-y py-3 leading-relaxed" :dir="textDir" :lang="lang" maxlength="2000" data-testid="quick-text" />
        </div>

        <div>
          <div class="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
            <p class="field-label">{{ t('quick.language') }}</p>
            <p class="text-xs text-muted">{{ t('quick.studentLanguage') }}: {{ LOCALE_NAMES[autoLang] }}</p>
          </div>
          <div role="group" :aria-label="t('quick.language')" class="grid grid-cols-3 gap-2">
            <button
              v-for="l in QUICK_LANGS" :key="l" type="button" class="chip min-h-10 text-sm" :aria-pressed="lang === l" :lang="l"
              :data-testid="`quick-lang-${l}`" @click="lang = l"
            >
{{ LOCALE_NAMES[l] }}
</button>
          </div>
        </div>

        <!-- how it goes out -->
        <div class="grid gap-2">
          <template v-if="joined">
            <button type="button" class="btn btn-plate btn-lg btn-block" :disabled="busy || !body" data-testid="quick-send-app" @click="sendApp()">
              <Spinner v-if="busy" /><template v-else><Send :size="18" :class="{ '-scale-x-100': isRtl }" />{{ t('quick.sendApp') }}</template>
            </button>
            <div v-if="phone" class="grid grid-cols-2 gap-2">
              <a :href="waHref" target="_blank" rel="noopener" class="btn btn-secondary whitespace-normal px-3 text-sm leading-tight" :aria-disabled="!body" data-testid="quick-send-whatsapp" @click="onWhatsapp($event, false)"><MessageCircle :size="18" />{{ t('quick.sendWhatsapp') }}</a>
              <a :href="waHref" target="_blank" rel="noopener" class="btn btn-secondary whitespace-normal px-3 text-center text-sm leading-tight" :aria-disabled="!body || busy" data-testid="quick-send-both" @click="onWhatsapp($event, true)">{{ t('quick.sendBoth') }}</a>
            </div>
            <p v-else class="text-xs text-muted">{{ t('quick.noPhone') }}</p>
          </template>
          <template v-else-if="phone">
            <a :href="waHref" target="_blank" rel="noopener" class="btn btn-plate btn-lg btn-block" :aria-disabled="!body" data-testid="quick-send-whatsapp" @click="onWhatsapp($event, false)"><MessageCircle :size="18" />{{ t('quick.sendWhatsapp') }}</a>
            <p class="text-xs text-muted">{{ t('quick.notInApp', { name: first }) }}</p>
          </template>
          <p v-else class="rounded-xl bg-amber-100 px-4 py-3 text-sm text-ink-2" data-testid="quick-no-channel">{{ t('quick.noChannel', { name: first }) }}</p>
        </div>
      </template>
    </div>
  </BottomSheet>
</template>
