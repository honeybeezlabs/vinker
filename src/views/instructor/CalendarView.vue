<script setup lang="ts">
// Day and week. Day is a list; week is a compact grid, tap a column to open its day.
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { locale, t } from '@/i18n'
import { ChevronRight, ChevronLeft, Plus, Ban, Trash2, UserPlus } from '@lucide/vue'
import { lessonsBetween, listBlockedTimes, listStudents, listVehicles, onLessonsChange, removeBlockedTime, type LessonWithStudent } from '@/lib/api'
import { LESSON_KINDS, formatMoney, type LessonKind } from '@/lib/domain'
import { useAsync } from '@/composables/useAsync'
import { humanError } from '@/lib/errors'
import { WEEKDAYS_SHORT, addDaysKey, dateKey, dayOfMonth, formatDayLong, formatMonth, formatTime, israelDateTime, todayKey, weekKeys, weekdayOf, TZ, timeRange } from '@/lib/time'
import { formatInTimeZone } from 'date-fns-tz'
import { useAuthStore } from '@/stores/auth'
import { parseDayKey } from '@/lib/teamDay'
import { useToast } from '@/composables/useToast'
import type { BlockedTime } from '@/lib/supabase'
import DayStrip from '@/components/calendar/DayStrip.vue'
import RoadTimeline, { type Stop } from '@/components/calendar/RoadTimeline.vue'
import LessonFormSheet from '@/components/instructor/LessonFormSheet.vue'
import LessonDetailSheet from '@/components/instructor/LessonDetailSheet.vue'
import BlockTimeSheet from '@/components/instructor/BlockTimeSheet.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import TopBar from '@/components/ui/TopBar.vue'
import SampleDataBanner from '@/components/pilot/SampleDataBanner.vue'
import SampleDataButton from '@/components/pilot/SampleDataButton.vue'

const auth = useAuthStore()
const toast = useToast()
const route = useRoute()
const mode = ref<'day' | 'week'>('day')
// `?day=` opens a given day and `?lesson=` that lesson (from the owner's team day).
const day = ref(parseDayKey(route.query.day) ?? todayKey())
let openLessonId = typeof route.query.lesson === 'string' ? route.query.lesson : null
const lessons = ref<LessonWithStudent[]>([])
const blocks = ref<BlockedTime[]>([])
const loading = ref(true)
const addOpen = ref(false)
const blockOpen = ref(false)
const detail = ref<LessonWithStudent | null>(null)
const reschedule = ref<LessonWithStudent | null>(null)

const week = computed(() => weekKeys(day.value))
const stripDays = computed(() => {
  const start = addDaysKey(week.value[0]!, -14)
  return Array.from({ length: 56 }, (_, i) => addDaysKey(start, i))
})
const vehicles = useAsync(() => 'i:vehicles', listVehicles)
const vehicleFilter = ref<string | null>(null)
// A brand-new diary: with nobody on the roster, the next step is a student, not a lesson.
const students = useAsync(() => 'i:students', listStudents)
const noStudents = computed(() => students.ready.value && !students.data.value?.length)
const activeVehicles = computed(() => (vehicles.data.value ?? []).filter((v) => v.active))
const byVehicle = (l: LessonWithStudent) => !vehicleFilter.value || l.vehicle_id === vehicleFilter.value
const dayLessons = computed(() => lessons.value.filter((l) => dateKey(l.starts_at) === day.value && byVehicle(l)))
const dayBlocks = computed(() => blocks.value.filter((b) => dateKey(b.starts_at) <= day.value && dateKey(new Date(new Date(b.ends_at).getTime() - 1)) >= day.value))
const counts = computed(() => {
  const c: Record<string, number> = {}
  for (const l of lessons.value) if (l.status === 'scheduled') c[dateKey(l.starts_at)] = (c[dateKey(l.starts_at)] ?? 0) + 1
  return c
})

// Week grid: 06:00–22:00, one row per hour.
const HOUR_START = 6
const HOUR_END = 22
const hourLabels = Array.from({ length: HOUR_END - HOUR_START }, (_, i) => `${String(HOUR_START + i).padStart(2, '0')}:00`)
function topPct(iso: string) {
  const h = Number(formatInTimeZone(new Date(iso), TZ, 'H')) + Number(formatInTimeZone(new Date(iso), TZ, 'm')) / 60
  return ((h - HOUR_START) / (HOUR_END - HOUR_START)) * 100
}
function heightPct(startIso: string, endIso: string) {
  return ((new Date(endIso).getTime() - new Date(startIso).getTime()) / 3600000 / (HOUR_END - HOUR_START)) * 100
}
const weekLessons = (key: string) => lessons.value.filter((l) => l.status === 'scheduled' && dateKey(l.starts_at) === key && byVehicle(l))
const weekEmpty = computed(() => week.value.every((k) => !weekLessons(k).length))
const weekBlocks = (key: string) => blocks.value.filter((b) => dateKey(b.starts_at) <= key && dateKey(new Date(new Date(b.ends_at).getTime() - 1)) >= key)
const clampBlock = (b: BlockedTime, key: string) => {
  const dayStart = israelDateTime(key, '00:00').getTime()
  const dayEnd = israelDateTime(addDaysKey(key, 1), '00:00').getTime()
  const s = new Date(Math.max(new Date(b.starts_at).getTime(), dayStart)).toISOString()
  const e = new Date(Math.min(new Date(b.ends_at).getTime(), dayEnd)).toISOString()
  return { s, e }
}

async function load() {
  const from = addDaysKey(week.value[0]!, -14)
  const to = addDaysKey(week.value[0]!, 42)
  try {
    const [l, b] = await Promise.all([lessonsBetween(from, to), listBlockedTimes(auth.instructorId!, from, to)])
    lessons.value = l
    blocks.value = b
    if (openLessonId) {
      detail.value = l.find((x) => x.id === openLessonId) ?? null
      openLessonId = null
    }
  } catch (e) {
    toast.error(humanError(e))
  } finally {
    loading.value = false
  }
}

async function unblock(b: BlockedTime) {
  try { await removeBlockedTime(b.id); toast.success(t('calendar.blockRemoved')); await load() } catch (e) { toast.error(humanError(e)) }
}

watch(() => week.value[0], load)
let unsub: (() => void) | null = null
onMounted(() => { void load(); unsub = onLessonsChange(load) })
onUnmounted(() => unsub?.())

const shiftWeek = (n: number) => (day.value = addDaysKey(day.value, 7 * n))
const dayStops = computed<Stop[]>(() => [
  ...dayLessons.value.map((l) => ({ id: l.id, startsAt: l.starts_at, endsAt: l.ends_at, title: l.student?.full_name ?? '', subtitle: [l.kind === 'lesson' ? null : LESSON_KINDS[l.kind as LessonKind], l.vehicle?.name, l.pickup_location, l.note].filter(Boolean).join(' · ') || undefined, status: l.status, highlight: l.kind === 'test' })),
  ...dayBlocks.value.map((b) => ({ id: b.id, startsAt: clampBlock(b, day.value).s, endsAt: clampBlock(b, day.value).e, title: b.reason ?? t('calendar.blocked'), kind: 'block' as const })),
])
// The day at a glance: how many, how many hours of teaching, from when to when, what it brings in.
const HOURS_LOCALE = { he: 'he-IL', ar: 'ar-IL-u-nu-latn', ru: 'ru-RU' } as const
const daySummary = computed(() => {
  const live = dayLessons.value.filter((l) => l.status === 'scheduled')
  if (!live.length) return null
  const minutes = live.reduce((n, l) => n + (new Date(l.ends_at).getTime() - new Date(l.starts_at).getTime()) / 60000, 0)
  const income = live.reduce((n, l) => n + Number(l.price ?? 0), 0)
  return {
    count: live.length,
    // "4.5" / "4,5": the decimal mark follows the language.
    hours: new Intl.NumberFormat(HOURS_LOCALE[locale.value], { maximumFractionDigits: 1 }).format(minutes / 60),
    from: formatTime(live[0]!.starts_at),
    to: formatTime(live[live.length - 1]!.ends_at),
    income,
    tests: live.filter((l) => l.kind === 'test').length,
  }
})
// Week grid colour by kind: tests are the plate, internal tests blue, lessons green.
const KIND_TONE: Record<string, string> = {
  test: 'border-plate-2 bg-[#fff3c4] text-ink',
  internal_test: 'border-info bg-info-100 text-[#1d3fa3]',
}
// A week column is ~26px at 360px wide: on the hour the grid lines already say ':00', so show just the hour.
// A week column is ~2.4rem wide at 360px: "16:40" does not fit, so minutes ride small and raised (16⁴⁰).
const gridTime = (iso: string) => { const [h, m] = formatTime(iso).split(':'); return { h: String(Number(h)), m: m === '00' ? '' : m } }
const toneOf = (k: string) => KIND_TONE[k] ?? 'border-brand bg-brand-100 text-brand-900'
const openStop = (s: Stop) => (detail.value = dayLessons.value.find((l) => l.id === s.id) ?? null)
const today = todayKey()
const nowPct = ref(topPct(new Date().toISOString()))
let nowTimer: number | undefined
onMounted(() => { nowTimer = window.setInterval(() => (nowPct.value = topPct(new Date().toISOString())), 60_000) })
onUnmounted(() => window.clearInterval(nowTimer))
</script>

<template>
  <main class="screen">
    <TopBar :title="t('calendar.title')">
      <template #end>
        <button type="button" class="btn btn-secondary btn-icon" :aria-label="t('calendar.blockTime')" @click="blockOpen = true"><Ban :size="20" /></button>
        <button type="button" class="btn btn-plate btn-icon" :aria-label="t('calendar.newLesson')" @click="addOpen = true"><Plus :size="24" :stroke-width="2.6" /></button>
      </template>
    </TopBar>

    <SampleDataBanner class="mb-4" @cleared="load" />

    <div class="mb-4 grid grid-cols-2 rounded-full bg-paper-2 p-1" role="tablist">
      <button v-for="m in (['day', 'week'] as const)" :key="m" type="button" role="tab" :aria-selected="mode === m" class="rounded-full py-2 text-sm font-semibold transition-colors" :class="mode === m ? 'bg-surface shadow-card' : 'text-muted'" @click="mode = m">{{ m === 'day' ? t('calendar.modeDay') : t('calendar.modeWeek') }}</button>
    </div>

    <!-- the vehicle schedule: one tap narrows the diary to a single vehicle (car, motorcycle, truck…) -->
    <div v-if="activeVehicles.length > 1" class="mb-3 flex gap-2 flex-wrap" role="group" :aria-label="t('calendar.vehicleFilter')">
      <button type="button" class="tag px-3 py-1.5" :class="!vehicleFilter ? 'bg-asphalt text-white' : 'tag-muted'" :aria-pressed="!vehicleFilter" @click="vehicleFilter = null">{{ t('calendar.allVehicles') }}</button>
      <button v-for="v in activeVehicles" :key="v.id" type="button" class="tag px-3 py-1.5" :class="vehicleFilter === v.id ? 'bg-asphalt text-white' : 'tag-muted'" :aria-pressed="vehicleFilter === v.id" @click="vehicleFilter = vehicleFilter === v.id ? null : v.id">{{ v.name }}</button>
    </div>

    <div class="mb-3 flex items-center justify-between">
      <button type="button" class="btn btn-ghost btn-icon" :aria-label="t('calendar.prevWeek')" @click="shiftWeek(-1)"><ChevronRight :size="22" class="dir-icon" /></button>
      <button type="button" class="font-semibold" @click="day = today">{{ formatMonth(israelDateTime(day, '12:00')) }}<span v-if="day !== today" class="ms-2 text-xs text-brand">{{ t('common.today') }}</span></button>
      <button type="button" class="btn btn-ghost btn-icon" :aria-label="t('calendar.nextWeek')" @click="shiftWeek(1)"><ChevronLeft :size="22" class="dir-icon" /></button>
    </div>

    <template v-if="mode === 'day'">
      <DayStrip v-model="day" :days="stripDays" :dots="counts" class="mb-5" />
      <p class="eyebrow mb-2">{{ formatDayLong(israelDateTime(day, '12:00')) }}</p>
      <div v-if="loading" class="grid gap-2" aria-busy="true"><div class="skeleton h-16" /><div class="skeleton h-16" /></div>
      <template v-else>
        <section v-if="daySummary" :key="`sum-${day}`" class="cockpit fade-up mb-4 px-4 py-3.5" data-testid="day-summary">
          <div class="relative grid grid-cols-3 text-center">
            <div class="px-1"><p class="num text-2xl font-bold leading-none text-plate">{{ daySummary.count }}</p><p class="mt-1 text-[0.6875rem] font-semibold text-white/55">{{ t('calendar.summary.lessons', { count: daySummary.count }) }}</p></div>
            <div class="border-x border-white/10 px-1"><p class="num text-2xl font-bold leading-none">{{ daySummary.hours }}</p><p class="mt-1 text-[0.6875rem] font-semibold text-white/55">{{ t('calendar.summary.hours') }}</p></div>
            <div class="px-1"><p class="num text-2xl font-bold leading-none"><bdi>{{ formatMoney(daySummary.income) }}</bdi></p><p class="mt-1 text-[0.6875rem] font-semibold text-white/55">{{ t('calendar.summary.income') }}</p></div>
          </div>
          <p class="relative mt-3 flex flex-wrap items-center justify-center gap-x-2 border-t border-white/10 pt-2.5 text-xs text-white/70">
            <span class="num font-semibold text-white">{{ timeRange(daySummary.from, daySummary.to) }}</span>
            <span v-if="daySummary.tests" class="tag bg-plate text-ink">{{ t('calendar.summary.tests', { count: daySummary.tests }) }}</span>
          </p>
        </section>
        <div v-if="dayBlocks.length" class="mb-3 flex flex-wrap gap-2">
          <button v-for="b in dayBlocks" :key="b.id" type="button" class="tag tag-muted gap-1.5 py-1.5 ps-3" :aria-label="t('calendar.removeBlock')" @click="unblock(b)">
            <Ban :size="12" />{{ b.reason ?? t('calendar.blocked') }} <span class="num">{{ timeRange(formatTime(clampBlock(b, day).s), formatTime(clampBlock(b, day).e) === '00:00' ? '24:00' : formatTime(clampBlock(b, day).e)) }}</span><Trash2 :size="12" class="text-danger" />
          </button>
        </div>
        <RoadTimeline v-if="dayStops.length" :key="day" :stops="dayStops" :show-now="day === today" @select="openStop" />
        <EmptyState v-else-if="noStudents" :title="t('start.empty.calendarTitle')" :text="t('start.empty.calendarText')" data-testid="calendar-empty">
          <div class="flex flex-wrap justify-center gap-2">
            <RouterLink to="/i/students" class="btn btn-plate btn-sm"><UserPlus :size="16" />{{ t('start.actions.addStudent') }}</RouterLink>
            <SampleDataButton @loaded="load" />
          </div>
        </EmptyState>
        <EmptyState v-else :title="t('calendar.emptyTitle')" :text="t('calendar.emptyText')">
          <div class="flex flex-wrap justify-center gap-2">
            <button type="button" class="btn btn-plate btn-sm" @click="addOpen = true"><Plus :size="16" :stroke-width="2.6" />{{ t('calendar.newLesson') }}</button>
            <button type="button" class="btn btn-secondary btn-sm" @click="blockOpen = true"><Ban :size="15" />{{ t('calendar.blockTime') }}</button>
          </div>
        </EmptyState>
      </template>
    </template>

    <template v-else>
      <div class="card overflow-hidden">
        <div class="grid border-b border-line" style="grid-template-columns: 2.5rem repeat(7, 1fr)">
          <div />
          <button v-for="k in week" :key="k" type="button" class="flex flex-col items-center py-2" @click="day = k; mode = 'day'">
            <span class="text-[0.625rem] font-semibold text-muted">{{ WEEKDAYS_SHORT[weekdayOf(israelDateTime(k, '12:00'))] }}</span>
            <span class="grid h-7 w-7 place-items-center rounded-full text-sm font-bold" :class="k === today ? 'bg-ink text-plate' : ''">{{ dayOfMonth(israelDateTime(k, '12:00')) }}</span>
          </button>
        </div>
        <div class="relative grid" style="grid-template-columns: 2.5rem repeat(7, 1fr); height: 48rem">
          <div class="relative">
            <span v-for="(h, i) in hourLabels" :key="h" class="absolute -translate-y-1/2 text-[0.6875rem] tabular-nums text-muted" :style="{ top: `${(i / hourLabels.length) * 100}%`, insetInlineStart: '0.25rem' }">{{ h }}</span>
          </div>
          <div v-for="k in week" :key="k" class="relative border-s border-line" @click="day = k; mode = 'day'">
            <div v-for="(h, i) in hourLabels" :key="h" class="absolute inset-x-0 border-t border-line/70" :style="{ top: `${(i / hourLabels.length) * 100}%` }" />
            <div v-for="b in weekBlocks(k)" :key="b.id" class="absolute inset-x-0.5 rounded bg-paper-2" :style="{ top: `${Math.max(0, topPct(clampBlock(b, k).s))}%`, height: `${Math.min(100, heightPct(clampBlock(b, k).s, clampBlock(b, k).e))}%`, backgroundImage: 'repeating-linear-gradient(135deg, transparent 0 4px, rgb(20 32 28 / 0.06) 4px 6px)' }" />
            <button v-for="l in weekLessons(k)" :key="l.id" type="button" class="absolute inset-x-0.5 overflow-hidden rounded-md border-s-[3px] px-1 py-0.5 text-start leading-tight transition-transform active:scale-95" :class="toneOf(l.kind)" :style="{ top: `${topPct(l.starts_at)}%`, minHeight: '2.25rem', height: `${heightPct(l.starts_at, l.ends_at)}%` }" :aria-label="t('calendar.weekLessonAria', { name: l.student?.full_name ?? '', time: formatTime(l.starts_at) })" @click.stop="detail = l">
              <span class="block whitespace-nowrap text-[0.625rem] font-bold tabular-nums tracking-tight"><bdi dir="ltr">{{ gridTime(l.starts_at).h }}<sup v-if="gridTime(l.starts_at).m" class="ms-px text-[0.5rem] font-semibold">{{ gridTime(l.starts_at).m }}</sup></bdi></span>
              <span class="block truncate text-[0.625rem]">{{ l.student?.full_name?.split(' ')[0] }}</span>
            </button>
            <div v-if="k === today && nowPct >= 0 && nowPct <= 100" class="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-danger" :style="{ top: `${nowPct}%` }" aria-hidden="true">
              <span class="absolute -top-[3px] -start-[3px] h-2 w-2 rounded-full bg-danger" />
            </div>
          </div>
        </div>
      </div>
      <!-- an empty week says what comes next instead of leaving a blank grid -->
      <div v-if="!loading && weekEmpty" class="fade-up mt-3 flex flex-wrap items-center gap-3 rounded-[1.25rem] border border-dashed border-line-2 px-4 py-4" data-testid="week-empty">
        <span class="min-w-0 flex-1 basis-48">
          <span class="block font-bold">{{ noStudents ? t('start.empty.calendarTitle') : t('start.empty.weekTitle') }}</span>
          <span class="block text-sm leading-snug text-muted">{{ noStudents ? t('dashboard.noStudents') : t('start.empty.weekText') }}</span>
        </span>
        <RouterLink v-if="noStudents" to="/i/students" class="btn btn-plate btn-sm shrink-0"><UserPlus :size="16" />{{ t('start.actions.addStudent') }}</RouterLink>
        <button v-else type="button" class="btn btn-plate btn-sm shrink-0" @click="addOpen = true"><Plus :size="16" :stroke-width="2.6" />{{ t('calendar.newLesson') }}</button>
      </div>
    </template>

    <LessonFormSheet :open="addOpen" :date-key="day" @close="addOpen = false" @saved="load" />
    <LessonFormSheet :open="!!reschedule" :lesson="reschedule" @close="reschedule = null" @saved="load" />
    <BlockTimeSheet :open="blockOpen" :date-key="day" @close="blockOpen = false" @saved="load" />
    <LessonDetailSheet :open="!!detail" :lesson="detail" @close="detail = null" @changed="load" @reschedule="(l) => { detail = null; reschedule = l }" />
  </main>
</template>
