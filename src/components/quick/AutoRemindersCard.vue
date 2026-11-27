<script setup lang="ts">
// Automatic lesson reminders: on or off, and how long before the lesson. The database sends them
// (private.send_due_reminders, every 5 minutes) to students who are in the app, in their language.
import { computed, onMounted, ref } from 'vue'
import { BellRing, MessageCircle, Smartphone } from '@lucide/vue'
import { LOCALE_NAMES, t } from '@/i18n'
import { humanError } from '@/lib/errors'
import { getActingInstructor } from '@/lib/supabase'
import { AUTO_REMINDER_HOURS, QUICK_HOURS, autoReminderHours, setAutoReminderHours, workingInstructorId } from '@/lib/quickData'
import { QUICK_LANGS, SAMPLE, quickMessage, type QuickLang } from '@/lib/quickMessages'
import { addDaysKey, israelDateTime, todayKey } from '@/lib/time'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import Spinner from '@/components/ui/Spinner.vue'

const auth = useAuthStore()
const toast = useToast()
const instructorId = computed(() => workingInstructorId(auth.userId))

const loading = ref(true)
const busy = ref(false)
const hours = ref<number | null>(null)
// Off remembers the last lead time, so turning it back on keeps the choice.
const lastHours = ref(24)
const previewLang = ref<QuickLang>('he')

onMounted(async () => {
  if (!instructorId.value) { loading.value = false; return }
  try {
    hours.value = await autoReminderHours(instructorId.value)
    if (hours.value) lastHours.value = hours.value
  } catch (e) { toast.error(humanError(e)) } finally { loading.value = false }
})

async function save(next: number | null) {
  if (!instructorId.value || busy.value || next === hours.value) return
  const before = hours.value
  hours.value = next // at once; the server follows
  busy.value = true
  try {
    await setAutoReminderHours(instructorId.value, next)
    if (next) lastHours.value = next
    // Keep the signed-in instructor's row in step, unless this is an employee's diary.
    if (!getActingInstructor() && auth.instructor) auth.instructor.auto_reminder_hours = next
    toast.success(before === null && next ? t('quick.auto.turnedOn') : next === null ? t('quick.auto.turnedOff') : t('common.status.saved'))
  } catch (e) {
    hours.value = before
    toast.error(humanError(e))
  } finally { busy.value = false }
}
const toggle = () => save(hours.value ? null : lastHours.value)
function onSelect(e: Event) {
  const v = Number((e.target as HTMLSelectElement).value)
  if (v) void save(v)
}

// Tomorrow at 11:40, Israel time.
const preview = computed(() => {
  const s = SAMPLE[previewLang.value]
  const startsAt = israelDateTime(addDaysKey(todayKey(), 1), '11:40')
  return quickMessage('reminder', previewLang.value, { studentName: s.name, lesson: { startsAt, kind: 'lesson', pickup: s.pickup } })
})
</script>

<template>
  <section class="card p-4" data-testid="auto-reminders-card">
    <div class="flex items-start gap-3">
      <span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl" :class="hours ? 'bg-plate text-ink' : 'bg-paper-2 text-ink-2'"><BellRing :size="20" /></span>
      <div class="min-w-0 flex-1">
        <h2 class="h2">{{ t('quick.auto.title') }}</h2>
        <p class="mt-0.5 text-sm text-ink-2">{{ t('quick.auto.text') }}</p>
      </div>
      <div v-if="loading" class="skeleton h-8 w-14 shrink-0 rounded-full" />
      <button
        v-else type="button" role="switch" class="switch shrink-0" :aria-checked="!!hours" :aria-label="t('quick.auto.toggleAria')"
        :disabled="busy || !instructorId" data-testid="auto-reminders-toggle" @click="toggle"
      >
<span class="knob" />
</button>
    </div>

    <div v-if="!loading && hours" class="fade-up mt-4 grid gap-2">
      <p class="field-label flex items-center gap-2">{{ t('quick.auto.lead') }} <Spinner v-if="busy" /></p>
      <div class="grid grid-cols-4 gap-2" role="group" :aria-label="t('quick.auto.lead')">
        <button
          v-for="h in QUICK_HOURS" :key="h" type="button" class="chip min-h-11 px-1.5 text-[0.8125rem]" :aria-pressed="hours === h"
          :disabled="busy" :data-testid="`auto-reminders-hours-${h}`" @click="save(h)"
        >
{{ t(`quick.auto.leads.${h}`) }}
</button>
      </div>
      <select class="input" :value="hours" :aria-label="t('quick.auto.leadAria')" :disabled="busy" data-testid="auto-reminders-select" @change="onSelect">
        <option v-for="h in AUTO_REMINDER_HOURS" :key="h" :value="h">{{ t(`quick.auto.leads.${h}`) }}</option>
      </select>
    </div>

    <ul class="mt-4 grid gap-2.5 text-sm text-ink-2">
      <li class="flex gap-2.5"><Smartphone :size="16" class="mt-0.5 shrink-0 text-brand" /><span>{{ t('quick.auto.whoApp') }}</span></li>
      <li class="flex gap-2.5"><MessageCircle :size="16" class="mt-0.5 shrink-0 text-muted" /><span>{{ t('quick.auto.whoNotApp') }}</span></li>
    </ul>
    <p class="mt-2 text-xs text-muted">{{ t('quick.auto.manual') }}</p>

    <div class="mt-4">
      <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p class="field-label">{{ t('quick.auto.preview') }}</p>
        <div role="group" :aria-label="t('quick.auto.previewAria')" class="flex gap-1">
          <button
            v-for="l in QUICK_LANGS" :key="l" type="button" class="rounded-lg px-2 py-1 text-xs font-semibold" :lang="l"
            :class="previewLang === l ? 'bg-asphalt text-white' : 'text-ink-2 hover:bg-paper-2'" :aria-pressed="previewLang === l" @click="previewLang = l"
          >
{{ LOCALE_NAMES[l] }}
</button>
        </div>
      </div>
      <p class="whitespace-pre-line rounded-2xl rounded-ss-md bg-paper-2 px-4 py-3 text-sm leading-relaxed" :dir="previewLang === 'ru' ? 'ltr' : 'rtl'" :lang="previewLang" data-testid="auto-reminders-preview">{{ preview }}</p>
    </div>
  </section>
</template>

<style scoped>
.switch { position: relative; width: 3.25rem; height: 2rem; border-radius: 999px; background: var(--color-line-2); transition: background-color var(--dur); }
.switch[aria-checked='true'] { background: var(--color-brand); }
.switch:disabled { opacity: 0.6; }
.knob { position: absolute; top: 0.25rem; inset-inline-start: 0.25rem; width: 1.5rem; height: 1.5rem; border-radius: 999px; background: #fff; box-shadow: 0 1px 3px rgb(11 13 18 / 0.25); transition: inset-inline-start var(--dur) var(--ease-spring); }
.switch[aria-checked='true'] .knob { inset-inline-start: 1.5rem; }
@media (prefers-reduced-motion: reduce) { .switch, .knob { transition: none; } }
</style>
