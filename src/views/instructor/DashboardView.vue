<script setup lang="ts">
// The instructor's day as a road. A puck marks "now"; stops are lessons; the week waits below.
import { wazeLink } from '@/lib/nav'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { t } from '@/i18n'
import { Plus, CalendarDays, Users, UserPlus, ChevronLeft, MessageCircle, TriangleAlert, Award, Cake, UsersRound, BriefcaseBusiness, Navigation, ClipboardCheck, Search } from '@lucide/vue'
import { lessonsBetween, listBlockedTimes, listStudents, onLessonsChange, type LessonWithStudent, pendingWrapUps } from '@/lib/api'
import { humanError } from '@/lib/errors'
import { addDaysKey, dateKey, formatDayLong, formatTime, greeting, lessonsCount, relativeDayLabel, todayKey } from '@/lib/time'
import { LESSON_KINDS, type LessonKind } from '@/lib/domain'
import { useAlerts } from '@/composables/useAlerts'
import { useAuthStore } from '@/stores/auth'
import { useAsync, invalidate } from '@/composables/useAsync'
import { useCountUp } from '@/composables/useCountUp'
import { useCountdown } from '@/composables/useCountdown'
import { useToast } from '@/composables/useToast'
import type { Stop } from '@/components/calendar/RoadTimeline.vue'
import RoadTimeline from '@/components/calendar/RoadTimeline.vue'
import LessonFormSheet from '@/components/instructor/LessonFormSheet.vue'
import LessonDetailSheet from '@/components/instructor/LessonDetailSheet.vue'
import WrapUpSheet from '@/components/wrapup/WrapUpSheet.vue'
import { openPalette } from '@/lib/palette'
import AppLogo from '@/components/ui/AppLogo.vue'
import ProgressRing from '@/components/ui/ProgressRing.vue'
import NotificationBell from '@/components/ui/NotificationBell.vue'
import VoiceAssistant from '@/components/platform/VoiceAssistant.vue'
import RemindersSheet from '@/components/instructor/RemindersSheet.vue'
import GettingStarted from '@/components/pilot/GettingStarted.vue'
import SampleDataBanner from '@/components/pilot/SampleDataBanner.vue'
import TeamSwitcher from '@/components/team/TeamSwitcher.vue'

const auth = useAuthStore()
const toast = useToast()
const today = todayKey()
const weekEnd = addDaysKey(today, 8)

const lessons = useAsync(() => 'i:lessons:' + today, () => lessonsBetween(today, weekEnd))
const blocks = useAsync(() => 'i:blocks:' + today, () => listBlockedTimes(auth.instructorId!, today, addDaysKey(today, 1)))
const students = useAsync(() => 'i:students', listStudents)
// Finished lessons still waiting for their summary, attendance and payment.
const wraps = useAsync(() => 'i:wraps:' + (auth.instructorId ?? ''), pendingWrapUps)
const wrapping = ref<LessonWithStudent | null>(null)
watch(() => lessons.error.value, (e) => e && toast.error(humanError(e)))

const { alerts } = useAlerts()
const remindersOpen = ref(false)
const tomorrowKey = addDaysKey(today, 1)
const addOpen = ref(false)
const detail = ref<LessonWithStudent | null>(null)
const reschedule = ref<LessonWithStudent | null>(null)

const live = computed(() => (lessons.data.value ?? []).filter((l) => l.status === 'scheduled'))
const todays = computed(() => (lessons.data.value ?? []).filter((l) => dateKey(l.starts_at) === today))
const nextLesson = computed(() => live.value.find((l) => new Date(l.ends_at) > new Date()) ?? null)
const { label: countdown } = useCountdown(() => nextLesson.value?.starts_at)
const tomorrows = computed(() => live.value.filter((l) => dateKey(l.starts_at) === tomorrowKey))
const kindLabel = (l: LessonWithStudent) => (l.kind === 'lesson' ? '' : LESSON_KINDS[l.kind as LessonKind])
const alertIcon = (tone: string) => (tone === 'plate' ? Award : tone === 'brand' ? Cake : TriangleAlert)

const todayStops = computed<Stop[]>(() => [
  ...todays.value.map((l) => ({ id: l.id, startsAt: l.starts_at, endsAt: l.ends_at, title: l.student?.full_name ?? '', subtitle: [kindLabel(l), l.vehicle?.name, l.pickup_location, l.note].filter(Boolean).join(' · ') || undefined, status: l.status, highlight: l.id === nextLesson.value?.id })),
  ...(blocks.data.value ?? []).map((b) => ({ id: b.id, startsAt: b.starts_at, endsAt: b.ends_at, title: b.reason ?? t('calendar.blocked'), kind: 'block' as const })),
])
const upcomingByDay = computed(() => {
  const groups = new Map<string, LessonWithStudent[]>()
  for (const l of live.value) {
    const k = dateKey(l.starts_at)
    if (k === today) continue
    groups.set(k, [...(groups.get(k) ?? []), l])
  }
  return [...groups.entries()]
})

const todayCount = computed(() => todays.value.filter((l) => l.status === 'scheduled').length)
const doneToday = computed(() => todays.value.filter((l) => l.status === 'scheduled' && new Date(l.ends_at) < new Date()).length)
const countToday = useCountUp(() => todayCount.value)
const countWeek = useCountUp(() => live.value.length)
const countStudents = useCountUp(() => students.data.value?.length ?? 0)
// A brand-new account: nobody on the roster yet, so "add a lesson" would open an empty form.
const noStudents = computed(() => students.ready.value && !students.data.value?.length)

const open = (s: Stop) => (detail.value = todays.value.find((l) => l.id === s.id) ?? null)
let unsub: (() => void) | null = null
onMounted(() => { unsub = onLessonsChange(() => invalidate('i:')) })
onUnmounted(() => unsub?.())
</script>

<template>
  <main class="screen">
    <header class="mb-4 flex items-center justify-between">
      <div class="min-w-0">
        <p class="eyebrow">{{ formatDayLong(new Date()) }}</p>
        <h1 class="h1 mt-0.5">{{ t('dashboard.greeting', { greeting: greeting(), name: auth.firstName }) }}</h1>
        <p v-if="auth.employedAt !== null" class="mt-1 flex items-center gap-1.5 text-sm font-semibold text-muted" data-testid="employed-at">
          <BriefcaseBusiness :size="15" class="shrink-0" /><span class="clamp-2">{{ t('team.employee.at', { school: auth.employedAt || t('team.employee.aSchool') }) }}</span>
        </p>
      </div>
      <div class="flex shrink-0 items-center gap-1">
        <button type="button" class="btn btn-secondary btn-icon" :aria-label="t('palette.open')" data-testid="palette-open" @click="openPalette"><Search :size="20" /></button>
        <VoiceAssistant />
        <NotificationBell to="/i/notifications" />
        <AppLogo :size="38" draw />
      </div>
    </header>

    <!-- The owner of a team: whose diary is on screen, and the whole team's day. -->
    <div v-if="auth.isTeamOwner" class="fade-up mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
      <TeamSwitcher block />
      <RouterLink to="/i/team" class="btn btn-secondary btn-sm" data-testid="team-day-link"><UsersRound :size="16" />{{ t('team.day.title') }}</RouterLink>
    </div>

    <!-- First steps are mine to take: not shown while running an employee's diary. -->
    <GettingStarted v-if="!auth.acting" class="mb-5" />
    <SampleDataBanner class="mb-5" />

    <!-- The cockpit: the next lesson on the start side, today's gauge on the end side. -->
    <section class="cockpit fade-up mb-5 p-5" :aria-label="t('dashboard.cockpit')">
      <div class="relative flex items-center gap-4">
        <div v-if="nextLesson" class="min-w-0 flex-1">
        <button type="button" class="block w-full text-start" data-testid="next-lesson" @click="detail = nextLesson">
          <p class="text-xs font-semibold text-white/55">{{ t('dashboard.nextLesson') }}</p>
          <p class="num mt-1 text-[2.75rem] font-bold leading-none tracking-tight">{{ formatTime(nextLesson.starts_at) }}</p>
          <p class="clamp-2 mt-2 font-semibold">{{ nextLesson.student?.full_name }}</p>
          <p class="clamp-2 text-sm text-white/55">{{ [kindLabel(nextLesson), nextLesson.vehicle?.name, nextLesson.pickup_location].filter(Boolean).join(' · ') || relativeDayLabel(nextLesson.starts_at) }}</p>
          <span class="countdown mt-2.5 inline-flex rounded-full bg-plate px-2.5 py-1 text-[0.6875rem] font-bold text-ink" :key="countdown">{{ countdown }}</span>
          <span v-if="nextLesson.student_status" class="eta ms-2 mt-2.5 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[0.6875rem] font-bold" :class="nextLesson.student_status === 'arrived' ? 'bg-brand text-white' : nextLesson.student_status === 'on_way' ? 'bg-white/15 text-white' : 'bg-amber-100 text-[#93520a]'" data-testid="next-eta">
            <span class="dot" aria-hidden="true" />{{ t(`eta.${nextLesson.student_status}`) }}
          </span>
        </button>
        <a
          v-if="nextLesson?.pickup_location" :href="wazeLink(nextLesson.pickup_location)" target="_blank" rel="noopener"
          class="drive mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/15"
          :aria-label="t('nav.drive.aria', { place: nextLesson.pickup_location })" data-testid="next-navigate"
        ><Navigation :size="14" class="text-plate" />{{ t('nav.drive.short') }}</a>
        </div>
        <div v-else class="min-w-0 flex-1">
          <p class="text-xs font-semibold text-white/55">{{ t('dashboard.nextLesson') }}</p>
          <p class="mt-1 text-2xl font-bold leading-tight">{{ t('dashboard.noUpcoming') }}</p>
          <RouterLink v-if="noStudents" to="/i/students" class="btn btn-plate btn-sm mt-3"><UserPlus :size="16" :stroke-width="2.4" />{{ t('start.actions.addStudent') }}</RouterLink>
          <button v-else type="button" class="btn btn-plate btn-sm mt-3" @click="addOpen = true"><Plus :size="16" :stroke-width="2.6" />{{ t('dashboard.addLesson') }}</button>
        </div>
        <div class="shrink-0 text-center">
          <ProgressRing :value="doneToday" :target="todayCount" :size="128" :stroke="10" dark :label="todayCount ? t('dashboard.ringLessons') : t('dashboard.ringFree')" />
        </div>
      </div>
      <div class="relative mt-4 grid grid-cols-3 border-t border-white/10 pt-3 text-center">
        <div><p class="num text-xl font-bold leading-none">{{ countToday }}</p><p class="mt-1 text-[0.6875rem] font-semibold text-white/50">{{ t('dashboard.statToday') }}</p></div>
        <div class="border-x border-white/10"><p class="num text-xl font-bold leading-none">{{ countWeek }}</p><p class="mt-1 text-[0.6875rem] font-semibold text-white/50">{{ t('dashboard.statWeek') }}</p></div>
        <RouterLink to="/i/students" class="rounded-lg transition-colors hover:bg-white/5"><p class="num text-xl font-bold leading-none text-plate">{{ countStudents }}</p><p class="mt-1 text-[0.6875rem] font-semibold text-white/50">{{ t('dashboard.statStudents') }}</p></RouterLink>
      </div>
    </section>

    <!-- Finished lessons waiting to be closed: one tap each, fifteen seconds each. -->
    <section v-if="wraps.data.value?.length" class="wraps fade-up-2 mb-6 overflow-hidden rounded-[1.5rem]" :aria-label="t('wrap.cardTitle')" data-testid="wrap-card">
      <div class="flex items-center gap-3 px-4 pt-4">
        <span class="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-ink text-plate"><ClipboardCheck :size="20" /></span>
        <div class="min-w-0 flex-1">
          <h2 class="font-bold leading-tight">{{ t('wrap.cardTitle') }}</h2>
          <p class="text-sm text-ink-2">{{ t('wrap.cardText', { n: wraps.data.value.length }) }}</p>
        </div>
      </div>
      <ul class="mt-3 divide-y divide-ink/10">
        <li v-for="w in wraps.data.value.slice(0, 4)" :key="w.id">
          <button type="button" class="flex w-full items-center gap-3 px-4 py-3 text-start hover:bg-ink/5" data-testid="wrap-open" @click="wrapping = w">
            <span class="min-w-0 flex-1">
              <span class="block truncate font-semibold">{{ w.student?.full_name }}</span>
              <span class="num block text-sm text-ink-2">{{ relativeDayLabel(w.starts_at) }} · <bdi dir="ltr">{{ formatTime(w.starts_at) }}</bdi></span>
            </span>
            <span class="btn btn-sm shrink-0 bg-ink text-plate">{{ t('wrap.cta') }}</span>
          </button>
        </li>
      </ul>
    </section>

    <!-- what needs attention, every line readable in full -->
    <section v-if="alerts.length" class="fade-up-2 mb-6" :aria-label="t('dashboard.attentionLabel')">
      <h2 class="h2 mb-2">{{ t('dashboard.attentionTitle') }} <span class="num font-medium text-muted">· {{ alerts.length }}</span></h2>
      <div class="card overflow-hidden">
        <RouterLink v-for="a in alerts" :key="a.id" :to="a.to" class="row" data-testid="alert">
          <span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl" :class="a.tone === 'danger' ? 'bg-danger-100 text-danger' : a.tone === 'amber' ? 'bg-amber-100 text-[#93520a]' : a.tone === 'plate' ? 'bg-plate text-ink' : 'bg-brand-50 text-brand'"><component :is="alertIcon(a.tone)" :size="17" /></span>
          <span class="min-w-0 flex-1"><span class="clamp-2 font-semibold leading-snug">{{ a.title }}</span><span class="clamp-2 text-sm text-muted">{{ a.text }}</span></span>
          <ChevronLeft :size="18" class="dir-icon shrink-0 text-line-2" />
        </RouterLink>
      </div>
    </section>

    <div v-if="lessons.loading.value" class="grid gap-3" aria-busy="true"><div class="skeleton h-24" /><div class="skeleton h-16" /><div class="skeleton h-16" /></div>

    <template v-else>
      <section class="fade-up-3 mb-7">
        <div class="mb-3 flex items-center justify-between">
          <h2 class="h2">{{ t('dashboard.todayTitle') }}<span v-if="todays.some((l) => l.status === 'scheduled')" class="font-semibold text-muted"> · {{ lessonsCount(todays.filter((l) => l.status === 'scheduled').length) }}</span></h2>
          <div class="flex gap-1">
            <RouterLink to="/i/calendar" class="btn btn-ghost btn-sm"><CalendarDays :size="16" />{{ t('dashboard.calendar') }}</RouterLink>
            <button v-if="!noStudents" type="button" class="btn btn-plate btn-sm" @click="addOpen = true"><Plus :size="16" :stroke-width="2.6" />{{ t('dashboard.addLesson') }}</button>
          </div>
        </div>
        <RoadTimeline v-if="todayStops.length" :stops="todayStops" show-now @select="open" />
        <div v-else-if="noStudents" class="rounded-[1.25rem] border border-dashed border-line-2 px-5 py-7" data-testid="dashboard-empty">
          <p class="text-xl font-bold">{{ t('start.empty.calendarTitle') }}</p>
          <p class="mt-1 text-sm text-muted">{{ t('dashboard.noStudents') }}</p>
          <RouterLink to="/i/students" class="btn btn-secondary btn-sm mt-4"><UserPlus :size="16" />{{ t('start.actions.addStudent') }}</RouterLink>
        </div>
        <div v-else class="rounded-[1.25rem] border border-dashed border-line-2 px-5 py-8">
          <p class="text-xl font-bold">{{ t('dashboard.quietTitle') }}</p>
          <p class="mt-1 text-sm text-muted">{{ t('dashboard.quietText') }}</p>
          <button type="button" class="btn btn-secondary btn-sm mt-4" @click="addOpen = true"><Plus :size="16" :stroke-width="2.6" />{{ t('start.actions.bookLesson') }}</button>
        </div>
      </section>

      <button v-if="tomorrows.length" type="button" class="card card-press fade-up-3 mb-7 flex w-full items-center gap-3 p-4 text-start" @click="remindersOpen = true">
        <span class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-plate text-ink"><MessageCircle :size="18" /></span>
        <span class="flex-1"><span class="block font-bold">{{ t('dashboard.remindersTitle') }}</span><span class="block text-sm text-muted">{{ t('dashboard.remindersText', { lessons: lessonsCount(tomorrows.length) }) }}</span></span>
        <ChevronLeft :size="18" class="dir-icon shrink-0 text-line-2" />
      </button>

      <section v-if="upcomingByDay.length" class="fade-up-4">
        <h2 class="h2 mb-3">{{ t('dashboard.laterThisWeek') }}</h2>
        <div v-for="[key, items] in upcomingByDay" :key="key" class="mb-4">
          <p class="eyebrow mb-1.5">{{ relativeDayLabel(items[0]!.starts_at) }} · {{ lessonsCount(items.length) }}</p>
          <div class="card overflow-hidden">
            <button v-for="l in items" :key="l.id" type="button" class="row w-full text-start" @click="detail = l">
              <span class="num w-[3.75rem] shrink-0 text-lg font-bold">{{ formatTime(l.starts_at) }}</span>
              <span class="h-8 w-1 rounded-full bg-brand-100" />
              <span class="min-w-0 flex-1 clamp-2 font-bold">{{ l.student?.full_name }}</span>
              <span v-if="kindLabel(l)" class="tag" :class="l.kind === 'test' ? 'tag-plate' : 'tag-muted'">{{ kindLabel(l) }}</span>
              <ChevronLeft :size="18" class="dir-icon shrink-0 text-line-2" />
            </button>
          </div>
        </div>
      </section>

      <RouterLink v-if="noStudents && todayStops.length" to="/i/students" class="card card-press fade-up-4 mt-2 flex items-center gap-3 p-4">
        <span class="grid h-10 w-10 place-items-center rounded-full bg-plate text-ink"><Users :size="18" /></span>
        <span class="flex-1 text-sm font-bold">{{ t('dashboard.noStudents') }}</span>
        <ChevronLeft :size="18" class="dir-icon shrink-0 text-line-2" />
      </RouterLink>
    </template>

    <RemindersSheet :open="remindersOpen" :lessons="tomorrows" @close="remindersOpen = false" />
    <LessonFormSheet :open="addOpen" @close="addOpen = false" @saved="invalidate('i:')" />
    <LessonFormSheet :open="!!reschedule" :lesson="reschedule" @close="reschedule = null" @saved="invalidate('i:')" />
    <WrapUpSheet :lesson="wrapping" @close="wrapping = null" @done="invalidate('i:')" />
    <LessonDetailSheet :open="!!detail" :lesson="detail" @close="detail = null" @changed="invalidate('i:')" @reschedule="(l) => { detail = null; reschedule = l }" />
  </main>
</template>

<style scoped>
.lane-glow { background: repeating-linear-gradient(90deg, rgb(255 212 59 / 0.35) 0 12px, transparent 12px 22px); }
.countdown { animation: pop 360ms var(--ease-spring) both; }
@media (prefers-reduced-motion: reduce) { .countdown { animation: none; } }
</style>

<style scoped>
.wraps { background: linear-gradient(135deg, var(--color-plate) 0%, #ffe27a 100%); box-shadow: var(--shadow-lift); }
.eta .dot { width: 0.4rem; height: 0.4rem; border-radius: 999px; background: currentColor; animation: eta-pulse 1.4s ease-in-out infinite; }
@keyframes eta-pulse { 50% { opacity: 0.3; } }
@media (prefers-reduced-motion: reduce) { .eta .dot { animation: none; } }
</style>
