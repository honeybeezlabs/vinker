<script setup lang="ts">
// The owner's command center: one day across the whole team. A cockpit board stacks every
// instructor's day on one hour axis (busy in plate yellow, free as open road, a "now" line today),
// then one lane per instructor with their lessons. Tapping a lesson opens it in that instructor's
// diary (acting for an employee); the lane's button opens their diary on that day.
import { computed, onMounted, onUnmounted, ref, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ChevronLeft, CalendarDays, School } from '@lucide/vue'
import { isRtl, locale, t } from '@/i18n'
import { onLessonsChange } from '@/lib/api'
import { humanError } from '@/lib/errors'
import { LESSON_KINDS, type LessonKind } from '@/lib/domain'
import { teamDay } from '@/lib/team'
import { lanesFor, parseDayKey, teachingHours, type TeamLesson, type TeamMember } from '@/lib/teamDay'
import { TZ, addDaysKey, formatDayLong, formatTime, israelDateTime, lessonsCount, timeRange, todayKey } from '@/lib/time'
import { formatInTimeZone } from 'date-fns-tz'
import { useAuthStore } from '@/stores/auth'
import { useAsync } from '@/composables/useAsync'
import { useToast } from '@/composables/useToast'
import TopBar from '@/components/ui/TopBar.vue'
import DayStrip from '@/components/calendar/DayStrip.vue'
import PlateAvatar from '@/components/ui/PlateAvatar.vue'
import EmptyState from '@/components/ui/EmptyState.vue'

const auth = useAuthStore()
const toast = useToast()
watchEffect(() => { document.title = `${t('team.day.title')} · ${t('common.appName')}` })

const today = todayKey()
const route = useRoute()
const router = useRouter()
// The chosen day rides in the address, so "back" from an instructor's diary returns to it.
const day = ref(parseDayKey(route.query.day) ?? today)
watch(day, (d) => { void router.replace({ query: d === today ? {} : { day: d } }) })
const stripDays = Array.from({ length: 42 }, (_, i) => addDaysKey(today, i - 7))

onMounted(() => { void auth.loadTeam().catch((e) => toast.error(humanError(e))) })
const lessons = useAsync(() => `team:day:${day.value}`, () => teamDay(day.value))
watch(() => lessons.error.value, (e) => e && toast.error(humanError(e)))
let unsub: (() => void) | null = null
onMounted(() => { unsub = onLessonsChange(() => void lessons.reload()) })
onUnmounted(() => unsub?.())

const teamReady = computed(() => auth.team.length > 0)
const hasTeam = computed(() => auth.isTeamOwner)
const lanes = computed(() => lanesFor(auth.team, (lessons.data.value ?? []).filter((l) => l.status === 'scheduled')))

// ---- the hour axis: 06:00–22:00, widened for a lesson outside it, in whole 4-hour steps
const hourOf = (iso: string) => Number(formatInTimeZone(new Date(iso), TZ, 'H')) + Number(formatInTimeZone(new Date(iso), TZ, 'm')) / 60
const axis = computed(() => {
  const all = lanes.value.flatMap((l) => l.lessons)
  let start = Math.min(6, ...all.map((l) => Math.floor(hourOf(l.starts_at))))
  let end = Math.max(22, ...all.map((l) => Math.ceil(hourOf(l.ends_at) || 24)))
  start = Math.max(0, start)
  end = Math.min(24, end)
  while ((end - start) % 4) {
    if (end < 24) end++
    else start--
  }
  const ticks = Array.from({ length: (end - start) / 4 + 1 }, (_, i) => `${String(start + i * 4).padStart(2, '0')}:00`)
  return { start, end, ticks }
})
const pct = (h: number) => ((h - axis.value.start) / (axis.value.end - axis.value.start)) * 100
const segment = (l: TeamLesson) => {
  const s = hourOf(l.starts_at)
  const e = Math.max(s + 0.25, hourOf(l.ends_at) || 24)
  return { insetInlineStart: `${pct(s)}%`, width: `${Math.max(1.5, pct(e) - pct(s))}%` }
}
const isToday = computed(() => day.value === today)
const nowPct = computed(() => {
  if (!isToday.value) return null
  const p = pct(hourOf(new Date().toISOString()))
  return p >= 0 && p <= 100 ? p : null
})

// ---- the numbers
const HOURS_LOCALE = { he: 'he-IL', ar: 'ar-IL-u-nu-latn', ru: 'ru-RU' } as const
const fmtHours = (n: number) => new Intl.NumberFormat(HOURS_LOCALE[locale.value], { maximumFractionDigits: 1 }).format(n)
const totals = computed(() => {
  const all = lanes.value.flatMap((l) => l.lessons)
  return { lessons: all.length, working: lanes.value.filter((l) => l.lessons.length).length, hours: fmtHours(teachingHours(all)) }
})
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name
const laneName = (m: TeamMember) => (m.is_me ? t('team.me') : m.full_name)
const laneTag = (m: TeamMember) => (m.is_me ? t('team.me') : t(`team.roles.${m.role}`))

function status(list: TeamLesson[]): { text: string; tone: 'busy' | 'free' | 'muted' } {
  if (!list.length) return { text: t('team.day.status.dayOff'), tone: 'muted' }
  if (day.value < today) return { text: lessonsCount(list.length), tone: 'muted' }
  if (!isToday.value) return { text: t('team.day.status.nextAt', { time: formatTime(list[0]!.starts_at) }), tone: 'muted' }
  const now = Date.now()
  const current = list.find((l) => new Date(l.starts_at).getTime() <= now && new Date(l.ends_at).getTime() > now)
  if (current) return { text: t('team.day.status.busyWith', { name: firstName(current.student_name), time: formatTime(current.ends_at) }), tone: 'busy' }
  const next = list.find((l) => new Date(l.starts_at).getTime() > now)
  if (next) return { text: t('team.day.status.freeUntil', { time: formatTime(next.starts_at) }), tone: 'free' }
  return { text: t('team.day.status.done'), tone: 'muted' }
}
const isNow = (l: TeamLesson) => isToday.value && new Date(l.starts_at).getTime() <= Date.now() && new Date(l.ends_at).getTime() > Date.now()
const isPast = (l: TeamLesson) => new Date(l.ends_at).getTime() < Date.now()
const kindLabel = (k: string) => (k === 'lesson' ? '' : LESSON_KINDS[k as LessonKind] ?? '')

// ---- into an instructor's diary
function calendarAt(lessonId?: string) {
  return { path: '/i/calendar', query: lessonId ? { day: day.value, lesson: lessonId } : { day: day.value } }
}
async function openDiary(m: TeamMember, lessonId?: string) {
  try {
    if (m.is_me) await auth.stopActing(calendarAt(lessonId))
    else await auth.startActing(m.instructor_id, calendarAt(lessonId))
  } catch (e) { toast.error(humanError(e)) }
}
</script>

<template>
  <main class="screen">
    <TopBar :title="t('team.day.title')" :subtitle="t('team.day.subtitle')" back="/i/more" />

    <DayStrip v-model="day" :days="stripDays" class="mb-4" />

    <div v-if="!teamReady || lessons.loading.value" class="grid gap-3" aria-busy="true">
      <div class="skeleton h-52 rounded-[1.75rem]" /><div class="skeleton h-40" /><div class="skeleton h-40" />
    </div>

    <template v-else-if="!hasTeam">
      <EmptyState :title="t('team.day.empty.title')" :text="t('team.day.empty.text')" />
      <RouterLink to="/i/school" class="btn btn-plate btn-block"><School :size="18" />{{ t('team.day.empty.action') }}</RouterLink>
    </template>

    <div v-else-if="lessons.error.value && !lessons.data.value" class="card fade-up p-5 text-center">
      <p class="font-bold">{{ t('common.status.error') }}</p>
      <button type="button" class="btn btn-secondary btn-sm mt-3" @click="lessons.reload()">{{ t('common.actions.retry') }}</button>
    </div>

    <template v-else>
      <!-- the cockpit: totals, then everyone's day on one hour axis -->
      <section class="cockpit fade-up p-5" :aria-label="t('team.day.cockpit')" data-testid="team-cockpit">
        <p class="text-[0.6875rem] font-bold tracking-wide text-plate">{{ formatDayLong(israelDateTime(day, '12:00')) }}</p>
        <dl class="mt-2 grid grid-cols-3 gap-2">
          <div><dt class="text-[0.6875rem] font-bold text-white/50">{{ t('team.day.stats.lessons') }}</dt><dd class="num mt-1 text-3xl font-bold leading-none">{{ totals.lessons }}</dd></div>
          <div class="border-s border-white/10 ps-3"><dt class="text-[0.6875rem] font-bold text-white/50">{{ t('team.day.stats.working') }}</dt><dd class="num mt-1 text-3xl font-bold leading-none">{{ totals.working }}<span class="text-lg text-white/40">/{{ lanes.length }}</span></dd></div>
          <div class="border-s border-white/10 ps-3"><dt class="text-[0.6875rem] font-bold text-white/50">{{ t('team.day.stats.hours') }}</dt><dd class="num mt-1 text-3xl font-bold leading-none">{{ totals.hours }}</dd></div>
        </dl>
        <div class="lane my-4" aria-hidden="true" />
        <p class="mb-2 text-[0.6875rem] font-bold text-white/50">{{ t('team.day.board') }}</p>
        <ul class="grid gap-2">
          <li v-for="lane in lanes" :key="lane.member.instructor_id" class="grid grid-cols-[4.75rem_1fr] items-center gap-2"
              :aria-label="t('team.day.boardAria', { name: laneName(lane.member), lessons: lessonsCount(lane.lessons.length), hours: t('team.day.hours', { hours: fmtHours(teachingHours(lane.lessons)) }) })">
            <span class="clamp-2 text-xs font-bold leading-tight text-white/80">{{ lane.member.is_me ? t('team.me') : firstName(lane.member.full_name) }}</span>
            <span class="track" aria-hidden="true">
              <span v-for="l in lane.lessons" :key="l.lesson_id" class="seg" :class="{ 'seg-test': l.kind === 'test', 'seg-past': isToday && isPast(l) }" :style="segment(l)" />
              <span v-if="nowPct !== null" class="now" :style="{ insetInlineStart: `${nowPct}%` }" />
            </span>
          </li>
        </ul>
        <div class="mt-1.5 grid grid-cols-[4.75rem_1fr] gap-2" aria-hidden="true">
          <span />
          <span class="num flex justify-between text-[0.625rem] font-semibold text-white/40" dir="ltr" :class="{ 'flex-row-reverse': isRtl }">
            <span v-for="tk in axis.ticks" :key="tk">{{ tk }}</span>
          </span>
        </div>
      </section>

      <!-- one lane per instructor -->
      <section class="stagger mt-5 grid gap-3">
        <article v-for="lane in lanes" :key="lane.member.instructor_id" class="card overflow-hidden" data-testid="team-lane" :data-instructor="lane.member.instructor_id">
          <header class="flex items-center gap-3 p-4 pb-3">
            <PlateAvatar :name="lane.member.full_name" :size="44" joined />
            <div class="min-w-0 flex-1">
              <p class="flex flex-wrap items-center gap-1.5">
                <span class="clamp-2 font-bold leading-tight">{{ lane.member.full_name }}</span>
                <span class="tag" :class="lane.member.is_me ? 'tag-plate' : 'tag-muted'">{{ laneTag(lane.member) }}</span>
              </p>
              <p class="mt-0.5 flex items-center gap-1.5 text-sm font-semibold" :class="status(lane.lessons).tone === 'busy' ? 'text-ink' : status(lane.lessons).tone === 'free' ? 'text-brand' : 'text-muted'">
                <span class="dot" :class="`dot-${status(lane.lessons).tone}`" aria-hidden="true" />
                <span class="clamp-2">{{ status(lane.lessons).text }}</span>
              </p>
            </div>
            <div class="shrink-0 text-end">
              <p class="num text-2xl font-bold leading-none">{{ lane.lessons.length }}</p>
              <p class="mt-1 text-[0.6875rem] font-semibold text-muted">{{ t('team.day.hours', { hours: fmtHours(teachingHours(lane.lessons)) }) }}</p>
            </div>
          </header>

          <ul v-if="lane.lessons.length" class="border-t border-line">
            <li v-for="l in lane.lessons" :key="l.lesson_id">
              <button
                type="button" class="row w-full text-start" :class="{ 'opacity-60': isToday && isPast(l) && !isNow(l) }" data-testid="team-lesson"
                :aria-label="t('team.day.lessonAria', { time: formatTime(l.starts_at), student: l.student_name, name: lane.member.full_name })"
                @click="openDiary(lane.member, l.lesson_id)"
              >
                <span class="num w-14 shrink-0 leading-tight" :aria-label="timeRange(formatTime(l.starts_at), formatTime(l.ends_at))"><span class="block font-bold">{{ formatTime(l.starts_at) }}</span><span class="block text-xs text-muted">{{ formatTime(l.ends_at) }}</span></span>
                <span class="h-8 w-1 shrink-0 rounded-full" :class="isNow(l) ? 'bg-plate' : l.kind === 'test' ? 'bg-ink' : 'bg-brand-100'" />
                <span class="min-w-0 flex-1">
                  <span class="clamp-2 font-bold leading-tight">{{ l.student_name }}</span>
                  <span v-if="l.vehicle_name" class="clamp-2 text-xs text-muted">{{ l.vehicle_name }}</span>
                </span>
                <span v-if="isNow(l)" class="tag tag-plate">{{ t('team.day.now') }}</span>
                <span v-else-if="kindLabel(l.kind)" class="tag" :class="l.kind === 'test' ? 'tag-plate' : 'tag-muted'">{{ kindLabel(l.kind) }}</span>
                <ChevronLeft :size="18" class="dir-icon shrink-0 text-line-2" />
              </button>
            </li>
          </ul>
          <p v-else class="border-t border-line px-4 py-3 text-sm text-muted">{{ t('team.day.laneEmpty') }}</p>

          <div class="border-t border-line p-3">
            <button type="button" class="btn btn-secondary btn-sm btn-block" :data-testid="`team-open-${lane.member.is_me ? 'me' : lane.member.instructor_id}`" @click="openDiary(lane.member)">
              <CalendarDays :size="16" />
              <span class="clamp-2">{{ lane.member.is_me ? t('team.day.openMine') : t('team.day.openDiary', { name: firstName(lane.member.full_name) }) }}</span>
            </button>
          </div>
        </article>
      </section>
    </template>
  </main>
</template>

<style scoped>
/* One instructor's day as a strip of road: open asphalt is free time, plate blocks are lessons. */
.track { position: relative; display: block; height: 1.375rem; border-radius: 0.5rem; background: rgb(255 255 255 / 0.07); overflow: hidden; }
.track::before {
  content: ''; position: absolute; inset-inline: 0.375rem; top: 50%; height: 1px;
  background: repeating-linear-gradient(90deg, rgb(255 255 255 / 0.18) 0 6px, transparent 6px 12px);
}
.seg { position: absolute; top: 0.1875rem; bottom: 0.1875rem; border-radius: 0.3125rem; background: var(--color-plate); box-shadow: inset 0 -1.5px 0 rgb(11 13 18 / 0.18); }
.seg-test { background: #fff; }
.seg-past { opacity: 0.45; }
.now { position: absolute; top: 0; bottom: 0; width: 2px; margin-inline-start: -1px; background: var(--color-danger); }
.dot { width: 0.5rem; height: 0.5rem; border-radius: 999px; flex-shrink: 0; }
.dot-busy { background: var(--color-plate-2); box-shadow: 0 0 0 3px rgb(255 212 59 / 0.3); }
.dot-free { background: var(--color-brand); box-shadow: 0 0 0 3px rgb(18 161 80 / 0.18); }
.dot-muted { background: var(--color-line-2); }
</style>
