<script setup lang="ts">
// Tomorrow's lessons, each with a reminder ready in the student's language. One tap per student:
// in the app for students who joined, WhatsApp for the others. Each one sent is recorded on the
// lesson (mark_reminder_sent), so the automatic reminder skips it, and lessons already reminded
// (by hand or by the automatic job) say so.
import { computed, ref, watch } from 'vue'
import { isRtl, t } from '@/i18n'
import { MessageCircle, Check, Send } from '@lucide/vue'
import type { LessonWithStudent } from '@/lib/api'
import { LESSON_KINDS, type LessonKind } from '@/lib/domain'
import { formatTime } from '@/lib/time'
import { whatsappHref } from '@/lib/phone'
import { humanError } from '@/lib/errors'
import { quickMessage } from '@/lib/quickMessages'
import { autoReminderHours, loadRecipients, markReminderSent, recipientLanguage, reminderTimes, sendInApp, toQuickLesson, workingInstructorId, type QuickRecipient } from '@/lib/quickData'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { invalidate } from '@/composables/useAsync'
import { haptics } from '@/composables/useHaptics'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import Spinner from '@/components/ui/Spinner.vue'

const props = defineProps<{ open: boolean; lessons: LessonWithStudent[] }>()
const emit = defineEmits<{ close: [] }>()
const auth = useAuthStore()
const toast = useToast()

const loading = ref(false)
const recipients = ref(new Map<string, QuickRecipient>())
const sentAt = ref(new Map<string, string | null>())
const busy = ref(new Set<string>())
const bulk = ref(false)
const autoOn = ref(false)

watch(() => props.open, async (open) => {
  if (!open) return
  sentAt.value = new Map(props.lessons.map((l) => [l.id, l.reminder_sent_at]))
  loading.value = true
  try {
    const instructorId = workingInstructorId(auth.userId)
    const [r, times, hours] = await Promise.all([
      loadRecipients(props.lessons.map((l) => l.student_id)),
      reminderTimes(props.lessons.map((l) => l.id)),
      instructorId ? autoReminderHours(instructorId).catch(() => null) : Promise.resolve(null),
    ])
    recipients.value = r
    sentAt.value = times
    autoOn.value = !!hours
  } catch (e) { toast.error(humanError(e)) } finally { loading.value = false }
}, { immediate: true })

const recipient = (l: LessonWithStudent) => recipients.value.get(l.student_id) ?? null
const joined = (l: LessonWithStudent) => !!recipient(l)?.profile_id
const phoneOf = (l: LessonWithStudent) => recipient(l)?.phone ?? l.student?.phone ?? null
const reminded = (l: LessonWithStudent) => sentAt.value.get(l.id) ?? null

function text(l: LessonWithStudent): string {
  const r = recipient(l)
  return quickMessage('reminder', r ? recipientLanguage(r) : 'he', {
    studentName: r?.full_name ?? l.student?.full_name ?? '',
    lesson: toQuickLesson(l, r?.pickup_location),
  })
}

function setSent(id: string) {
  sentAt.value = new Map(sentAt.value).set(id, new Date().toISOString())
}
async function record(l: LessonWithStudent) {
  await markReminderSent(l.id)
  setSent(l.id)
}

async function sendApp(l: LessonWithStudent): Promise<boolean> {
  const r = recipient(l)
  if (!r || busy.value.has(l.id)) return false
  busy.value = new Set(busy.value).add(l.id)
  try {
    await sendInApp(r, text(l))
    await record(l)
    haptics.tap()
    return true
  } catch (e) {
    haptics.error()
    toast.error(humanError(e))
    return false
  } finally {
    const next = new Set(busy.value)
    next.delete(l.id)
    busy.value = next
  }
}
async function sendOne(l: LessonWithStudent) {
  if (await sendApp(l)) { toast.success(t('quick.reminders.sentCount', { count: 1 })); invalidate('i:lessons') }
}
// The link opens WhatsApp with the text; this records the reminder on the lesson.
function onWhatsapp(l: LessonWithStudent) {
  setSent(l.id)
  record(l).then(() => invalidate('i:lessons')).catch((e) => toast.error(humanError(e)))
}

const pendingInApp = computed(() => props.lessons.filter((l) => joined(l) && !reminded(l)))
const allDone = computed(() => !loading.value && props.lessons.length > 0 && props.lessons.every((l) => reminded(l)))
async function sendAll() {
  if (bulk.value) return
  bulk.value = true
  let n = 0
  for (const l of pendingInApp.value.slice()) if (await sendApp(l)) n++
  bulk.value = false
  if (n) { haptics.confirm(); toast.success(t('quick.reminders.sentCount', { count: n })); invalidate('i:lessons') }
}
</script>

<template>
  <BottomSheet :open="open" :title="t('dashboard.remindersTitle')" @close="emit('close')">
    <p class="mb-2 text-sm text-ink-2">{{ t('quick.reminders.hint') }}</p>
    <p v-if="autoOn" class="mb-3 rounded-xl bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-900">{{ t('quick.reminders.autoOn') }}</p>

    <div v-if="loading && !recipients.size" class="grid gap-2" aria-busy="true"><div class="skeleton h-16" /><div class="skeleton h-16" /></div>
    <template v-else>
      <button
        v-if="pendingInApp.length > 1" type="button" class="btn btn-plate btn-block mb-3" :disabled="bulk" data-testid="reminders-send-all" @click="sendAll"
      >
<Spinner v-if="bulk" /><template v-else><Send :size="18" :class="{ '-scale-x-100': isRtl }" />{{ t('quick.reminders.allApp', { count: pendingInApp.length }) }}</template>
</button>
      <p v-if="allDone" class="mb-3 flex items-center gap-2 text-sm font-semibold text-brand-700" role="status"><Check :size="16" />{{ t('quick.reminders.allDone') }}</p>

      <ul class="card max-h-[55dvh] overflow-y-auto overscroll-contain">
        <li v-for="l in lessons" :key="l.id" class="row" data-testid="reminder-row">
          <span class="num w-12 shrink-0 font-bold">{{ formatTime(l.starts_at) }}</span>
          <span class="min-w-0 flex-1">
            <span class="clamp-2 font-bold">{{ l.student?.full_name }}</span>
            <span class="block text-xs text-muted">{{ LESSON_KINDS[l.kind as LessonKind] }}</span>
            <span v-if="reminded(l)" class="mt-0.5 flex items-center gap-1 text-xs font-semibold text-brand-700" data-testid="reminder-sent"><Check :size="12" />{{ t('quick.reminders.reminded', { time: formatTime(reminded(l)!) }) }}</span>
          </span>
          <button
            v-if="joined(l)" type="button" class="btn btn-sm shrink-0" :class="reminded(l) ? 'btn-secondary' : 'btn-plate'"
            :disabled="busy.has(l.id) || bulk" data-testid="reminder-send-app" @click="sendOne(l)"
          >
<Spinner v-if="busy.has(l.id)" /><template v-else><Send :size="15" :class="{ '-scale-x-100': isRtl }" />{{ t('quick.reminders.sendApp') }}</template>
</button>
          <a
            v-else-if="phoneOf(l)" :href="whatsappHref(phoneOf(l)!, text(l))" target="_blank" rel="noopener"
            class="btn btn-sm shrink-0" :class="reminded(l) ? 'btn-secondary' : 'btn-plate'" data-testid="reminder-whatsapp" @click="onWhatsapp(l)"
          ><MessageCircle :size="15" />{{ t('quick.reminders.whatsapp') }}</a>
          <span v-else class="shrink-0 text-xs text-muted">{{ t('quick.reminders.noPhone') }}</span>
        </li>
      </ul>
    </template>
  </BottomSheet>
</template>
