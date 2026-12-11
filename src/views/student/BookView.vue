<script setup lang="ts">
// Pick a day, pick a time, confirm. Slots are always fetched live from the database.
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { CalendarPlus, Check, CalendarX, Zap, MapPin } from '@lucide/vue'
import { t } from '@/i18n'
import { haptics } from '@/composables/useHaptics'
import { invalidate } from '@/composables/useAsync'
import AppLogo from '@/components/ui/AppLogo.vue'
import { availableDays, availableSlots, bookLesson, rescheduleLesson } from '@/lib/api'
import { humanError } from '@/lib/errors'
import { buildIcs, downloadIcs } from '@/lib/ics'
import { addDaysKey, dateKey, formatDayLong, formatTime, israelDateTime, relativeDayLabel, todayKey, timeRange } from '@/lib/time'
import { supabase, type Lesson } from '@/lib/supabase'
import { useOnline } from '@/composables/useOnline'
import { useAuthStore } from '@/stores/auth'
import { useStudentContext } from '@/composables/useStudentContext'
import TopBar from '@/components/ui/TopBar.vue'
import DayStrip from '@/components/calendar/DayStrip.vue'
import SlotGrid from '@/components/calendar/SlotGrid.vue'

const route = useRoute()
const { online } = useOnline()
const { rules, instructor, ensure } = useStudentContext()
const auth = useAuthStore()

const rescheduleId = typeof route.query.reschedule === 'string' ? route.query.reschedule : null
const original = ref<Lesson | null>(null)

const day = ref(todayKey())
const slots = ref<Array<{ starts_at: string; ends_at: string }>>([])
const loadingSlots = ref(true)
const selected = ref<string | null>(null)
const double = ref(false)
const pickup = ref(auth.student?.pickup_location ?? '')
const busy = ref(false)
const error = ref<string | null>(null)
const done = ref<Lesson | null>(null)
// Free-slot count per day, straight from the database. Unknown (still loading) never disables a day.
const dayCounts = ref<Record<string, number> | null>(null)
const daysReady = ref(false)
const nearest = ref<{ day: string; startsAt: string } | null>(null)
let pickAfterLoad: string | null = null
// From a "a slot opened" notification: open that day with the freed time already chosen.
const freedAt = typeof route.query.at === 'string' && !Number.isNaN(Date.parse(route.query.at)) ? route.query.at : null
if (freedAt && !rescheduleId) { day.value = dateKey(new Date(freedAt)); pickAfterLoad = freedAt }

// A double lesson is two lesson lengths back to back; the instructor can switch it off.
const canDouble = computed(() => !rescheduleId && rules.value?.allow_double !== false)
const minutes = computed(() => (double.value ? (rules.value?.lesson_minutes ?? 40) * 2 : original.value ? Math.round((new Date(original.value.ends_at).getTime() - new Date(original.value.starts_at).getTime()) / 60000) : undefined))
const days = computed(() => Array.from({ length: (rules.value?.max_days_ahead ?? 21) + 1 }, (_, i) => addDaysKey(todayKey(), i)))
const isFull = (key: string) => !!dayCounts.value && (dayCounts.value[key] ?? 0) === 0
const firstFreeDay = computed(() => days.value.find((k) => dayCounts.value && (dayCounts.value[k] ?? 0) > 0) ?? null)
const nothingFree = computed(() => !!dayCounts.value && !firstFreeDay.value)

async function loadSlots() {
  loadingSlots.value = true
  selected.value = null
  error.value = null
  try {
    slots.value = await availableSlots(day.value, undefined, minutes.value)
    // The exact time, or the free slot closest to it within an hour: a freed lesson booked by
    // hand may sit off the slot grid (09:00 on a 08:00/08:40/09:20 grid).
    const want = pickAfterLoad ? Date.parse(pickAfterLoad) : NaN
    const hit = Number.isNaN(want) ? undefined : slots.value
      .map((x) => ({ x, d: Math.abs(Date.parse(x.starts_at) - want) }))
      .filter((c) => c.d <= 3_600_000).sort((a, b) => a.d - b.d)[0]?.x
    if (hit) selected.value = hit.starts_at
  } catch (e) { error.value = humanError(e); slots.value = [] } finally { loadingSlots.value = false; pickAfterLoad = null }
}
watch(day, loadSlots)
watch(double, async () => { await loadDays(); await loadSlots() })

async function loadDays() {
  const list = days.value
  try {
    const rows = await availableDays(list[0]!, list[list.length - 1]!, undefined, minutes.value)
    dayCounts.value = Object.fromEntries(rows.map((r) => [r.day, r.slots]))
    const first = firstFreeDay.value
    nearest.value = first ? { day: first, startsAt: (await availableSlots(first, undefined, minutes.value))[0]?.starts_at ?? '' } : null
    if (nearest.value && !nearest.value.startsAt) nearest.value = null
  } catch { dayCounts.value = null } finally { daysReady.value = true }
}

function takeNearest() {
  if (!nearest.value) return
  pickAfterLoad = nearest.value.startsAt
  if (day.value === nearest.value.day) void loadSlots()
  else day.value = nearest.value.day
}

onMounted(async () => {
  await ensure()
  if (rescheduleId) {
    const { data: l } = await supabase.from('lessons').select('*').eq('id', rescheduleId).maybeSingle()
    original.value = l
  }
  await loadDays()
  // A freed slot keeps its own day; otherwise jump to the first day with room.
  const first = freedAt && !rescheduleId ? day.value : firstFreeDay.value ?? todayKey()
  if (first !== day.value) day.value = first
  else await loadSlots()
})

async function confirm() {
  if (!selected.value) return
  busy.value = true
  error.value = null
  try {
    const when = new Date(selected.value)
    done.value = rescheduleId ? await rescheduleLesson(rescheduleId, when) : await bookLesson(when, { kind: double.value ? 'double' : 'lesson', pickup: pickup.value.trim() || undefined })
    haptics.confirm()
    invalidate('student:')
  } catch (e) {
    haptics.error()
    // Refresh first (it clears the error state), then show why the booking failed.
    await Promise.all([loadSlots(), loadDays()])
    error.value = humanError(e)
  } finally { busy.value = false }
}

function addToCalendar() {
  if (!done.value) return
  downloadIcs(`shiur-${dateKey(done.value.starts_at)}.ics`, buildIcs({
    uid: done.value.id, startsAt: new Date(done.value.starts_at), endsAt: new Date(done.value.ends_at),
    title: instructor.value ? t('student.ics.lessonWith', { name: instructor.value.full_name }) : t('student.ics.lesson'),
  }))
}
</script>

<template>
  <main class="screen">
    <template v-if="done">
      <!-- The lesson is booked: the indicator blinks, for every kind of vehicle. -->
      <div class="night relative -mx-5 -mt-4 overflow-hidden rounded-b-[2rem]" style="padding-top: env(safe-area-inset-top)">
        <div class="grid h-[15rem] place-items-center"><AppLogo :size="112" draw /></div>
        <div class="check pointer-events-none absolute inset-x-0 bottom-5 flex justify-center">
          <span class="grid h-14 w-14 place-items-center rounded-full bg-plate text-ink shadow-float"><Check :size="30" :stroke-width="3.2" /></span>
        </div>
      </div>
      <div class="pt-7 text-center">
        <p class="eyebrow fade-up">{{ rescheduleId ? t('student.book.moved') : t('student.book.booked') }}</p>
        <p class="display fade-up-2 mt-2">{{ formatDayLong(done.starts_at) }}</p>
        <p class="num fade-up-2 mt-2 text-3xl font-bold text-brand">{{ timeRange(formatTime(done.starts_at), formatTime(done.ends_at)) }}</p>
        <p v-if="instructor" class="fade-up-3 mt-2 text-sm text-muted">{{ t('student.book.seeYou', { name: instructor.full_name }) }}</p>
        <div class="fade-up-4 mt-8 grid w-full gap-2">
          <button type="button" class="btn btn-secondary btn-block" @click="addToCalendar"><CalendarPlus :size="18" />{{ t('student.book.addToCalendar') }}</button>
          <RouterLink to="/s" replace class="btn btn-primary btn-lg btn-block">{{ t('student.book.home') }}</RouterLink>
        </div>
      </div>
    </template>

    <template v-else>
      <TopBar :title="rescheduleId ? t('student.book.titleMove') : t('student.home.book')" back="/s" />
      <p v-if="original" class="mb-4 rounded-xl bg-paper-2 px-4 py-3 text-sm">{{ t('student.book.instead', { day: formatDayLong(original.starts_at), time: formatTime(original.starts_at) }) }}</p>

      <button v-if="nearest && online" type="button" class="nearest fade-up relative mb-4 flex w-full items-center gap-3 overflow-hidden rounded-2xl bg-asphalt px-4 py-3.5 text-start text-white" style="box-shadow: var(--shadow-ink)" data-testid="nearest-slot" @click="takeNearest">
        <span class="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-plate text-ink"><Zap :size="18" :stroke-width="2.6" /></span>
        <span class="relative flex-1">
          <span class="block text-xs font-bold text-white/60">{{ t('student.book.nearest') }}</span>
          <span class="num block text-lg font-bold">{{ relativeDayLabel(nearest.startsAt) }} · {{ formatTime(nearest.startsAt) }}</span>
        </span>
        <span class="relative text-sm font-bold text-plate">{{ t('student.book.pick') }}</span>
      </button>

      <div v-if="canDouble" class="mb-4 grid grid-cols-2 gap-2" role="group" :aria-label="t('student.book.length')">
        <button type="button" class="chip" :aria-pressed="!double" @click="double = false">{{ t('student.book.single', { minutes: t('common.minutesShort', { n: rules?.lesson_minutes ?? 40 }) }) }}</button>
        <button type="button" class="chip" :aria-pressed="double" data-testid="double-toggle" @click="double = true">{{ t('student.book.double', { minutes: t('common.minutesShort', { n: (rules?.lesson_minutes ?? 40) * 2 }) }) }}</button>
      </div>

      <DayStrip v-if="daysReady" v-model="day" :days="days" :disabled="isFull" class="mb-5" />
      <div v-else class="-mx-5 mb-5 flex gap-2 overflow-hidden px-5" aria-hidden="true">
        <div v-for="n in 7" :key="n" class="skeleton h-[4.6rem] w-[3.5rem] shrink-0 rounded-2xl" />
      </div>
      <p v-if="nothingFree" class="mb-4 rounded-xl bg-paper-2 px-4 py-3 text-sm text-ink-2">{{ t('student.book.nothingFree') }}</p>

      <div class="mb-3 flex items-baseline justify-between">
        <h2 class="h2">{{ relativeDayLabel(israelDateTime(day, '12:00')) }}</h2>
        <span v-if="!loadingSlots && slots.length" class="text-sm text-muted">{{ t('student.book.freeCount', { count: slots.length }) }}</span>
      </div>

      <div v-if="!online" class="rounded-xl bg-paper-2 px-4 py-6 text-center text-sm text-muted">{{ t('student.book.offline') }}</div>
      <SlotGrid v-else v-model="selected" :slots="slots" :loading="loadingSlots" />
      <div v-if="online && !loadingSlots && !slots.length && !error" class="fade-up py-8">
        <CalendarX :size="28" class="text-muted" />
        <p class="mt-3 text-xl font-bold">{{ t('student.book.noSlots') }}</p>
        <p class="mt-1 text-sm text-muted">{{ t('student.book.noSlotsHint') }}</p>
      </div>
      <p v-if="error" class="mt-3 rounded-xl bg-danger-100 px-4 py-3 text-sm font-bold text-danger" role="alert">{{ error }}</p>

      <Transition name="rise">
        <div v-if="selected" class="fixed inset-x-0 z-30 px-4" style="bottom: calc(5.25rem + env(safe-area-inset-bottom))">
          <div class="mx-auto max-w-md rounded-[1.5rem] bg-surface/92 p-2 backdrop-blur-xl" style="box-shadow: var(--shadow-dock)">
            <label v-if="!rescheduleId" class="mb-2 flex items-center gap-2 rounded-2xl bg-paper px-3">
              <MapPin :size="16" class="shrink-0 text-muted" />
              <input v-model="pickup" class="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none" :placeholder="t('student.book.pickupPlaceholder')" maxlength="160" :aria-label="t('student.book.pickup')" />
            </label>
            <button type="button" class="btn btn-primary btn-lg btn-block" :class="{ driving: busy }" :disabled="busy" data-testid="confirm-booking" @click="confirm">
              <span class="car" aria-hidden="true"><svg width="26" height="14" viewBox="0 0 26 14"><rect x="0" y="1" width="26" height="12" rx="4" fill="#f6f4ef" /><rect x="4" y="3" width="5" height="8" rx="1.5" fill="#8fb6d8" /><rect x="17" y="3" width="5" height="8" rx="1.5" fill="#8fb6d8" /><rect x="10" y="4" width="6" height="6" rx="1" fill="#ffd43b" /></svg></span>
              <span class="label whitespace-normal text-center leading-tight">{{ busy ? t('student.book.busy') : t(rescheduleId ? 'student.book.confirmMove' : 'student.book.confirmBook', { when: `${relativeDayLabel(selected)} · ${formatTime(selected)}` }) }}</span>
            </button>
          </div>
        </div>
      </Transition>
    </template>
  </main>
</template>

<style scoped>
.nearest { transition: transform var(--dur) var(--ease-out-soft); }
.nearest:active { transform: scale(0.98); }
.rise-enter-active, .rise-leave-active { transition: transform 300ms var(--ease-spring), opacity 200ms; }
.rise-enter-from, .rise-leave-to { transform: translateY(24px); opacity: 0; }
.check { animation: check-in 480ms var(--ease-spring) 2.6s both; }
@keyframes check-in { from { opacity: 0; transform: translateY(12px) scale(0.6); } to { opacity: 1; transform: none; } }
/* On press the little car crosses the button while the booking is written. */
.car { position: absolute; inset-inline-start: -2rem; top: 50%; translate: 0 -50%; opacity: 0; }
.driving .car { opacity: 1; animation: drive 1.1s linear infinite; }
@keyframes drive { from { inset-inline-start: -2rem; } to { inset-inline-start: calc(100% + 0.5rem); } }
@media (prefers-reduced-motion: reduce) { .check { animation: none; } .driving .car { animation: none; opacity: 0; } }
</style>
