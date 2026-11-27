<script setup lang="ts">
// The school's vehicle board: who has which shared vehicle when.
// Top: the week as a matrix, one row per shared vehicle, a day per column, each cell a tiny lane
// with the day's bookings on it. Tap a day and the lanes open below on a real time axis, one row
// per vehicle, a block per booking. Mine in plate yellow; other instructors' blocks carry their name.
// Student names never cross instructors; the board only knows instructor names.
import { computed, nextTick, ref, watch } from 'vue'
import { ChevronLeft, ChevronRight } from '@lucide/vue'
import { isRtl, t } from '@/i18n'
import { vehicleBoard, type BoardRow } from '@/lib/platform'
import { humanError } from '@/lib/errors'
import {
  WEEKDAYS_SHORT, addDaysKey, dateKey, dayOfMonth, formatDayLong, formatDayShort, formatTime,
  israelDateTime, relativeDayLabel, timeRange, todayKey, weekKeys, weekdayOf,
} from '@/lib/time'
import { useAsync } from '@/composables/useAsync'
import { useToast } from '@/composables/useToast'
import { haptics } from '@/composables/useHaptics'
import VehicleKindIcon from '@/components/instructor/VehicleKindIcon.vue'
import ClassBadge from '@/components/instructor/ClassBadge.vue'

export interface BoardVehicle { id: string; name: string; kind: string; licence_category: string; owner_name?: string }
const props = defineProps<{ vehicles: BoardVehicle[] }>()

const toast = useToast()
const today = todayKey()
const anchor = ref(today)
const days = computed(() => weekKeys(anchor.value))
const from = computed(() => days.value[0]!)
const to = computed(() => days.value[6]!)
const isThisWeek = computed(() => days.value.includes(today))
const selected = ref(today)

const board = useAsync(() => `i:school:board:${from.value}`, () => vehicleBoard(from.value, to.value))
watch(board.error, (e) => { if (e) toast.error(humanError(e)) })

const HOUR_PX = 64
const toMinutes = (iso: string) => { const [h, m] = formatTime(iso).split(':').map(Number) as [number, number]; return h * 60 + m }

type Block = BoardRow & { day: string; start: number; end: number; label: string }
const blocks = computed<Block[]>(() => (board.data.value ?? []).map((r) => {
  const start = toMinutes(r.starts_at)
  // A booking that runs past midnight is drawn to the end of its day.
  const end = dateKey(r.ends_at) === dateKey(r.starts_at) ? toMinutes(r.ends_at) : 24 * 60
  return {
    ...r, day: dateKey(r.starts_at), start, end,
    label: t('school.board.blockAria', {
      vehicle: r.vehicle_name, day: relativeDayLabel(r.starts_at), time: timeRange(formatTime(r.starts_at), formatTime(r.ends_at)),
      who: r.mine ? t('school.board.me') : r.instructor_name,
    }),
  }
}))

// Rows: every shared vehicle, plus any vehicle that has bookings this week but is no longer listed.
const rows = computed<BoardVehicle[]>(() => {
  const list = [...props.vehicles]
  for (const b of blocks.value) {
    if (!list.some((v) => v.id === b.vehicle_id)) list.push({ id: b.vehicle_id, name: b.vehicle_name, kind: '', licence_category: '' })
  }
  return list
})

// The hours the lanes cover: at least 07–21, stretched to whatever the week holds.
const hours = computed(() => {
  let lo = 7 * 60
  let hi = 21 * 60
  for (const b of blocks.value) { lo = Math.min(lo, b.start); hi = Math.max(hi, b.end) }
  return { from: Math.floor(lo / 60), to: Math.min(24, Math.ceil(hi / 60)) }
})
const span = computed(() => (hours.value.to - hours.value.from) * 60)
const ticks = computed(() => Array.from({ length: hours.value.to - hours.value.from + 1 }, (_, i) => hours.value.from + i))
const pct = (min: number) => `${((min - hours.value.from * 60) / span.value) * 100}%`
const px = (min: number) => ((min - hours.value.from * 60) / 60) * HOUR_PX
/** Length of a stretch of minutes, as a share of the day lane and in pixels on the timeline. */
const lenPct = (mins: number) => `${(mins / span.value) * 100}%`
const lenPx = (mins: number) => (mins / 60) * HOUR_PX
const laneWidth = computed(() => (hours.value.to - hours.value.from) * HOUR_PX)

const cell = (vehicleId: string, day: string) => blocks.value.filter((b) => b.vehicle_id === vehicleId && b.day === day)
const dayCount = (day: string) => blocks.value.filter((b) => b.day === day).length
const weekCount = computed(() => blocks.value.length)
const dayBlocks = computed(() => blocks.value.filter((b) => b.day === selected.value))
const shortName = (name: string) => name.trim().split(/\s+/)[0] ?? name

const now = ref(new Date())
const nowMin = computed(() => toMinutes(now.value.toISOString()))
const showNow = computed(() => selected.value === today && nowMin.value >= hours.value.from * 60 && nowMin.value <= hours.value.to * 60)

function pickDay(day: string) {
  if (day !== selected.value) haptics.tap()
  selected.value = day
}
function shiftWeek(n: number) {
  haptics.tap()
  anchor.value = addDaysKey(anchor.value, n * 7)
  selected.value = days.value.includes(today) ? today : days.value[0]!
}
function thisWeek() {
  anchor.value = today
  selected.value = today
}

// Bring the first booking of the chosen day (or the morning) into view, without moving the page.
const scroller = ref<HTMLElement | null>(null)
watch([selected, () => board.data.value], async () => {
  await nextTick()
  const el = scroller.value
  if (!el) return
  now.value = new Date()
  const first = dayBlocks.value.reduce<number | null>((m, b) => (m === null ? b.start : Math.min(m, b.start)), null)
  const target = Math.max(0, px((first ?? (selected.value === today ? nowMin.value : 8 * 60)) - 30))
  el.scrollTo({ left: isRtl.value ? -target : target, behavior: 'auto' })
}, { immediate: true })

const weekLabel = computed(() => `${formatDayShort(israelDateTime(from.value, '12:00'))} – ${formatDayShort(israelDateTime(to.value, '12:00'))}`)
const dayDate = (key: string) => israelDateTime(key, '12:00')
</script>

<template>
  <section class="cockpit board p-4" :aria-label="t('school.board.title')">
    <!-- header: the week and how to move through it -->
    <div class="flex items-start gap-2">
      <div class="min-w-0 flex-1">
        <p class="text-[0.6875rem] font-bold tracking-wide text-plate">{{ t('school.board.title') }}</p>
        <p class="mt-0.5 text-lg font-bold leading-tight">{{ weekLabel }}</p>
        <p class="mt-0.5 text-xs text-white/55">
          <template v-if="board.loading.value">{{ t('common.status.loading') }}</template>
          <template v-else>{{ t('school.board.weekCount', { count: weekCount }) }}</template>
        </p>
      </div>
      <button v-if="!isThisWeek" type="button" class="btn btn-sm nav-btn" @click="thisWeek">{{ t('school.board.thisWeek') }}</button>
      <button type="button" class="btn btn-icon nav-btn" :aria-label="t('school.board.prevWeek')" :title="t('school.board.prevWeek')" @click="shiftWeek(-1)"><ChevronRight :size="20" class="dir-icon" /></button>
      <button type="button" class="btn btn-icon nav-btn" :aria-label="t('school.board.nextWeek')" :title="t('school.board.nextWeek')" @click="shiftWeek(1)"><ChevronLeft :size="20" class="dir-icon" /></button>
    </div>

    <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.6875rem] font-bold text-white/65">
      <span class="flex items-center gap-1.5"><span class="h-2.5 w-4 rounded-full bg-plate" />{{ t('school.board.legendMine') }}</span>
      <span class="flex items-center gap-1.5"><span class="legend-other h-2.5 w-4 rounded-full" />{{ t('school.board.legendOthers') }}</span>
    </div>

    <!-- the week matrix -->
    <div class="matrix mt-3" role="group" :aria-label="t('school.board.weekGrid')">
      <div class="matrix-row">
        <span aria-hidden="true" />
        <button
          v-for="d in days" :key="d" type="button" class="day-head" :class="{ 'is-sel': d === selected, 'is-today': d === today }"
          :aria-pressed="d === selected" :aria-label="t('school.board.dayAria', { day: formatDayLong(dayDate(d)), count: dayCount(d) })" @click="pickDay(d)"
        >
          <span class="text-[0.625rem] font-bold opacity-70">{{ WEEKDAYS_SHORT[weekdayOf(dayDate(d))] }}</span>
          <span class="num text-sm font-bold leading-none">{{ dayOfMonth(dayDate(d)) }}</span>
        </button>
      </div>
      <template v-if="board.loading.value">
        <div v-for="v in Math.max(1, rows.length)" :key="v" class="matrix-row" aria-hidden="true">
          <span class="dark-skel h-9" /><span v-for="d in 7" :key="d" class="dark-skel h-9" />
        </div>
      </template>
      <template v-else>
        <div v-for="v in rows" :key="v.id" class="matrix-row">
          <span class="row-head" aria-hidden="true">
            <span class="clamp-2 text-[0.75rem] font-bold leading-tight">{{ v.name }}</span>
          </span>
          <button
            v-for="d in days" :key="d" type="button" class="cell" :class="{ 'is-sel': d === selected, 'is-past': d < today }"
            :aria-label="t('school.board.cellAria', { vehicle: v.name, day: formatDayShort(dayDate(d)), count: cell(v.id, d).length })"
            @click="pickDay(d)"
          >
            <span class="num cell-count" :class="{ 'opacity-0': !cell(v.id, d).length }">{{ cell(v.id, d).length }}</span>
            <span class="cell-track" aria-hidden="true">
              <span v-for="b in cell(v.id, d)" :key="b.starts_at + b.instructor_id" class="cell-seg" :class="b.mine ? 'is-mine' : 'is-other'" :style="{ insetInlineStart: pct(b.start), width: lenPct(Math.max(b.end - b.start, 20)) }" />
            </span>
          </button>
        </div>
      </template>
    </div>

    <div class="lane my-4" aria-hidden="true" />

    <!-- the chosen day on a real time axis -->
    <div class="flex items-baseline justify-between gap-3">
      <h3 class="font-bold">{{ formatDayLong(dayDate(selected)) }}</h3>
      <span class="shrink-0 text-xs font-bold text-white/55">{{ dayBlocks.length ? t('school.board.dayCount', { count: dayBlocks.length }) : t('school.board.dayFree') }}</span>
    </div>
    <div ref="scroller" class="timeline mt-2 -mx-4 overflow-x-auto px-4 pb-1" tabindex="0" role="region" :aria-label="t('school.board.dayLanes')">
      <div class="relative" :style="{ width: `calc(${laneWidth}px + 6.5rem)` }">
        <!-- hour ticks -->
        <div class="flex">
          <span class="lane-label-space shrink-0" />
          <div class="relative h-5 shrink-0" :style="{ width: `${laneWidth}px` }" aria-hidden="true">
            <span v-for="h in ticks" :key="h" class="tick num" :style="{ insetInlineStart: `${(h - hours.from) * HOUR_PX}px` }">{{ String(h).padStart(2, '0') }}</span>
          </div>
        </div>
        <ul class="grid gap-1.5">
          <li v-for="v in rows" :key="v.id" class="flex items-stretch">
            <span class="lane-label shrink-0">
              <span class="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white/8 text-plate"><VehicleKindIcon :kind="v.kind" :size="15" /></span>
              <span class="min-w-0 flex-1 clamp-2 text-[0.75rem] font-bold leading-tight">{{ v.name }}</span>
              <ClassBadge v-if="v.licence_category" :category="v.licence_category" size="sm" tone="light" />
            </span>
            <div class="day-lane relative h-14 shrink-0" :style="{ width: `${laneWidth}px`, backgroundSize: `${HOUR_PX}px 100%` }">
              <span
                v-for="b in dayBlocks.filter((x) => x.vehicle_id === v.id)" :key="b.starts_at + b.instructor_id"
                class="block-item" :class="b.mine ? 'is-mine' : 'is-other'" role="img" :aria-label="b.label" :title="b.label"
                :style="{ insetInlineStart: `${px(b.start)}px`, width: `${Math.max(lenPx(b.end - b.start), 34)}px` }"
              >
                <span class="num block text-[0.625rem] font-bold leading-none opacity-75" dir="ltr">{{ formatTime(b.starts_at) }}</span>
                <span class="mt-0.5 block text-[0.75rem] font-bold leading-tight">{{ b.mine ? t('school.board.me') : shortName(b.instructor_name) }}</span>
              </span>
            </div>
          </li>
        </ul>
        <span v-if="showNow" class="now-line" aria-hidden="true" :style="{ insetInlineStart: `calc(6.5rem + ${px(nowMin)}px)` }" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.nav-btn { min-height: 2.25rem; background: rgb(255 255 255 / 0.08); color: #fff; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.1); }
.nav-btn.btn-icon { width: 2.25rem; }
.nav-btn:hover { background: rgb(255 255 255 / 0.14); }
.legend-other { background: rgb(255 255 255 / 0.22); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.45); }

.matrix { display: grid; gap: 0.25rem; }
.matrix-row { display: grid; grid-template-columns: 4.75rem repeat(7, minmax(0, 1fr)); gap: 0.25rem; align-items: stretch; }
.row-head { display: flex; align-items: center; min-width: 0; padding-inline-end: 0.25rem; }
.day-head {
  display: flex; flex-direction: column; align-items: center; gap: 0.2rem; padding-block: 0.35rem; border-radius: 0.65rem;
  color: rgb(255 255 255 / 0.85); position: relative; cursor: pointer;
  transition: background-color var(--dur-fast), color var(--dur-fast);
}
.day-head.is-today::after { content: ''; position: absolute; bottom: 0.1rem; width: 0.9rem; height: 2px; border-radius: 2px; background: var(--color-plate); }
.day-head.is-sel { background: var(--color-plate); color: var(--color-ink); }
.day-head.is-sel::after { background: var(--color-ink); }

.cell {
  display: flex; flex-direction: column; justify-content: space-between; gap: 0.3rem; min-height: 2.6rem; padding: 0.3rem 0.25rem 0.35rem;
  border-radius: 0.6rem; background: rgb(255 255 255 / 0.05); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.06); cursor: pointer;
  transition: background-color var(--dur-fast), box-shadow var(--dur-fast), transform var(--dur-fast) var(--ease-spring);
}
.cell:hover { background: rgb(255 255 255 / 0.09); }
.cell:active { transform: scale(0.95); }
.cell.is-sel { background: rgb(255 212 59 / 0.12); box-shadow: inset 0 0 0 1.5px rgb(255 212 59 / 0.7); }
.cell.is-past { opacity: 0.55; }
.cell-count { font-size: 0.75rem; font-weight: 700; line-height: 1; text-align: center; }
.cell-track { position: relative; display: block; height: 0.375rem; border-radius: 999px; background: rgb(255 255 255 / 0.08); overflow: hidden; }
.cell-seg { position: absolute; top: 0; bottom: 0; border-radius: 999px; min-width: 3px; }
.cell-seg.is-mine { background: var(--color-plate); }
.cell-seg.is-other { background: rgb(255 255 255 / 0.75); }

.timeline { scrollbar-width: thin; scrollbar-color: rgb(255 255 255 / 0.2) transparent; overscroll-behavior-x: contain; }
.timeline:focus-visible { outline-offset: -2px; }
.lane-label-space { width: 6.5rem; }
.lane-label {
  position: sticky; inset-inline-start: 0; z-index: 2; width: 6.5rem; display: flex; align-items: center; gap: 0.35rem;
  padding-inline-end: 0.5rem; background: var(--color-asphalt);
}
.tick { position: absolute; top: 0; transform: translateX(50%); font-size: 0.625rem; font-weight: 700; color: rgb(255 255 255 / 0.45); }
[dir='ltr'] .tick { transform: translateX(-50%); }
.day-lane {
  border-radius: 0.75rem; background-color: rgb(255 255 255 / 0.04);
  background-image: linear-gradient(to right, rgb(255 255 255 / 0.07) 1px, transparent 1px);
  box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.06);
}
.block-item {
  position: absolute; top: 0.3rem; bottom: 0.3rem; padding: 0.3rem 0.4rem; border-radius: 0.55rem; overflow: hidden;
  animation: block-in var(--dur-slow) var(--ease-out-soft) both;
}
.block-item.is-mine { background: var(--color-plate); color: var(--color-ink); box-shadow: 0 8px 18px -10px rgb(245 194 17 / 0.9), inset 0 -2px 0 rgb(11 13 18 / 0.12); }
.block-item.is-other { background: rgb(255 255 255 / 0.14); color: #fff; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.3); }
.now-line { position: absolute; top: 1.25rem; bottom: 0; width: 2px; margin-inline-start: -1px; background: var(--color-danger); border-radius: 2px; z-index: 1; pointer-events: none; }
.now-line::before { content: ''; position: absolute; top: -3px; inset-inline-start: -3px; width: 8px; height: 8px; border-radius: 999px; background: var(--color-danger); }

.dark-skel { display: block; border-radius: 0.6rem; background: rgb(255 255 255 / 0.07); animation: pulse 1.4s ease-in-out infinite; }
@keyframes pulse { 50% { opacity: 0.45; } }
@keyframes block-in { from { opacity: 0; transform: scaleX(0.6); } to { opacity: 1; transform: none; } }

@media (prefers-reduced-motion: reduce) {
  .block-item, .dark-skel { animation: none; }
  .day-head, .cell { transition: none; }
}
</style>
