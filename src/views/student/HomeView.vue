<script setup lang="ts">
// Student home: the next lesson as a ticket, the road toward the test, one big button.
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { CalendarPlus, BookOpenCheck, ChevronLeft, Flame, MessagesSquare } from '@lucide/vue'
import { t } from '@/i18n'
import { onLessonsChange, studentOverview, upcomingLessons, type LessonWithStudent } from '@/lib/api'
import { LESSON_KINDS, theoryTag, type LessonKind } from '@/lib/domain'
import { formatDayLong, greeting, lessonsCount, relativeDayLabel } from '@/lib/time'
import { onMessages, unreadMessages } from '@/lib/messages'
import { EXAM_QUESTIONS, attemptsKey, fetchAttempts, isMock, streakDays } from '@/lib/theory'
import { useAuthStore } from '@/stores/auth'
import { useAsync, invalidate } from '@/composables/useAsync'
import { useStudentContext } from '@/composables/useStudentContext'
import { useToast } from '@/composables/useToast'
import { humanError } from '@/lib/errors'
import AppLogo from '@/components/ui/AppLogo.vue'
import NotificationBell from '@/components/ui/NotificationBell.vue'
import ProgressRing from '@/components/ui/ProgressRing.vue'
import RoadTimeline from '@/components/calendar/RoadTimeline.vue'
import LessonTicket from '@/components/student/LessonTicket.vue'
import EtaBar from '@/components/student/EtaBar.vue'
import EarlierCard from '@/components/student/EarlierCard.vue'
import LessonSheet from '@/components/student/LessonSheet.vue'

const auth = useAuthStore()
const toast = useToast()
const { instructor, ensure } = useStudentContext()

const lessons = useAsync(() => 'student:upcoming', () => upcomingLessons(10))
// The road to the test comes from the same server answer as the progress screen (student_overview):
// it knows the licence class minimum (A1 is 15, not the instructor's car default) and licences held.
const overview = useAsync(() => 'student:overview', () => studentOverview())
watch(() => lessons.error.value, (e) => e && toast.error(humanError(e)))

const next = computed(() => lessons.data.value?.[0] ?? null)
const rest = computed(() => (lessons.data.value ?? []).slice(1, 6))
const road = computed(() => (overview.data.value ? { done: overview.data.value.lessons_done, target: overview.data.value.target } : null))
const canBook = computed(() => auth.student?.can_book !== false && auth.student?.status === 'active')
const detail = ref<LessonWithStudent | null>(null)

// The theory card: the last round of the student's class and the practice streak.
const theory = useAsync(() => attemptsKey(auth.student?.id ?? 'none'), () => (auth.student ? fetchAttempts(auth.student.id) : Promise.resolve([])))
const theoryRounds = computed(() => (theory.data.value ?? []).filter((a) => a.category === theoryTag(auth.student?.licence_category ?? 'B')))
const lastRound = computed(() => theoryRounds.value[0] ?? null)
const theoryStreak = computed(() => streakDays(theoryRounds.value))
const theoryLine = computed(() => {
  const a = lastRound.value
  if (!a) return t('student.home.theory.start')
  return t(isMock(a) ? 'student.home.theory.lastMock' : 'student.home.theory.lastRound', { n: a.correct, total: isMock(a) ? EXAM_QUESTIONS : a.total })
})

// Messages from the instructor: the unread count, live.
const unread = useAsync(() => 'messages:unread:me', () => (auth.userId ? unreadMessages(auth.userId) : Promise.resolve(0)))

let unsub: (() => void) | null = null
let unsubMessages: (() => void) | null = null
onMounted(() => {
  void ensure()
  unsub = onLessonsChange(() => invalidate('student:'))
  unsubMessages = onMessages(() => invalidate('messages:unread'), auth.student?.id)
})
onUnmounted(() => { unsub?.(); unsubMessages?.() })
</script>

<template>
  <main class="screen">
    <header class="mb-6 flex items-start justify-between">
      <div>
        <p class="eyebrow">{{ formatDayLong(new Date()) }}</p>
        <h1 class="display mt-1">{{ greeting() }},<br />{{ auth.firstName }}</h1>
      </div>
      <div class="flex items-center gap-1">
        <NotificationBell to="/s/notifications" />
        <AppLogo :size="40" draw />
      </div>
    </header>

    <div v-if="lessons.loading.value" class="grid gap-4" aria-busy="true">
      <div class="skeleton h-56 rounded-[1.5rem]" />
      <div class="skeleton h-14 rounded-full" />
      <div class="skeleton h-28" />
    </div>

    <template v-else>
      <LessonTicket v-if="next" :lesson="next" :instructor="instructor" @open="detail = next" />
      <EtaBar v-if="next" :key="next.id" :lesson="next" />

      <section v-else class="ticket-empty fade-up relative overflow-hidden rounded-[1.5rem] bg-asphalt p-5 text-white" style="box-shadow: var(--shadow-ink)">
        <p class="relative text-xs font-bold text-white/60">{{ t('student.home.nextLesson') }}</p>
        <p class="relative mt-2 text-3xl font-bold leading-tight">{{ t('student.home.notYet') }}</p>
        <p class="relative mt-2 text-sm text-white/70"><template v-if="instructor">{{ t('student.home.calendarOpen', { name: instructor.full_name }) }} </template>{{ t('student.home.pickAndGo') }}</p>
      </section>

      <RouterLink v-if="canBook" to="/s/book" class="btn btn-plate btn-lg btn-block fade-up-2 mt-4" data-testid="book-cta">
        <CalendarPlus :size="22" :stroke-width="2.4" />{{ next ? t('student.home.bookAnother') : t('student.home.book') }}
      </RouterLink>
      <EarlierCard v-if="canBook" class="fade-up-2 mt-3" />
      <p v-else class="fade-up-2 mt-4 rounded-2xl bg-paper-2 px-4 py-3 text-center text-sm text-ink-2">{{ t('student.home.bookViaInstructor', { name: instructor?.full_name ?? t('student.instructorFallback') }) }}</p>

      <RouterLink v-if="road" to="/s/progress" class="fade-up-3 mt-7 flex items-center gap-5" data-testid="home-road">
        <ProgressRing :value="road.done" :target="road.target" />
        <div class="min-w-0 flex-1">
          <p class="h2">{{ t('student.home.road') }}</p>
          <p class="mt-1 text-sm leading-relaxed text-ink-2">
            <template v-if="road.done === 0">{{ t('student.home.firstAhead', { lessons: lessonsCount(road.target) }) }}</template>
            <template v-else-if="road.done >= road.target">{{ t('student.home.pastMin', { lessons: lessonsCount(road.target) }) }}</template>
            <template v-else>{{ t('student.home.toMin', { lessons: lessonsCount(road.target - road.done) }) }}</template>
          </p>
          <p class="mt-1 text-sm font-bold text-brand">{{ t('student.home.allProgress') }}</p>
        </div>
      </RouterLink>
      <div v-else class="skeleton mt-7 h-20 rounded-2xl" aria-hidden="true" />

      <RouterLink to="/s/messages" class="card card-press fade-up-4 mt-7 flex items-center gap-4 p-4" data-testid="home-messages">
        <span class="relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-asphalt text-plate">
          <MessagesSquare :size="21" />
          <span v-if="unread.data.value" class="num absolute -end-1 -top-1 grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-danger px-1 text-[0.625rem] font-bold leading-none text-white" aria-hidden="true">{{ unread.data.value > 9 ? '9+' : unread.data.value }}</span>
        </span>
        <span class="min-w-0 flex-1">
          <span class="block font-bold">{{ t('messages.home.title') }}</span>
          <span class="block text-sm leading-snug" :class="unread.data.value ? 'font-bold text-ink' : 'text-ink-2'" data-testid="home-messages-line">{{ unread.data.value ? t('messages.home.unread', { count: unread.data.value }) : t('messages.home.line') }}</span>
        </span>
        <ChevronLeft :size="18" class="dir-icon shrink-0 text-muted" aria-hidden="true" />
      </RouterLink>

      <RouterLink to="/s/theory" class="card card-press fade-up-4 mt-3 flex items-center gap-4 p-4" data-testid="home-theory">
        <span class="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-asphalt text-plate"><BookOpenCheck :size="21" /></span>
        <span class="min-w-0 flex-1">
          <span class="block font-bold">{{ t('student.home.theory.title') }}</span>
          <span class="block text-sm leading-snug text-ink-2">{{ theoryLine }}</span>
        </span>
        <span v-if="theoryStreak" class="tag tag-plate"><Flame :size="12" />{{ t('student.home.theory.streak', { count: theoryStreak }) }}</span>
        <ChevronLeft :size="18" class="dir-icon shrink-0 text-muted" aria-hidden="true" />
      </RouterLink>

      <section v-if="rest.length" class="fade-up-4 mt-8">
        <div class="mb-3 flex items-center justify-between">
          <h2 class="h2">{{ t('student.home.ahead') }}</h2>
          <RouterLink to="/s/lessons" class="btn btn-ghost btn-sm">{{ t('common.actions.all') }}</RouterLink>
        </div>
        <RoadTimeline :stops="rest.map((l) => ({ id: l.id, startsAt: l.starts_at, endsAt: l.ends_at, title: relativeDayLabel(l.starts_at), subtitle: formatDayLong(l.starts_at), tag: l.kind === 'lesson' ? undefined : LESSON_KINDS[l.kind as LessonKind], highlight: l.kind === 'test' }))" @select="(s) => (detail = rest.find((l) => l.id === s.id) ?? null)" />
      </section>
    </template>

    <LessonSheet :open="!!detail" :lesson="detail" @close="detail = null" @changed="invalidate('student:')" />
  </main>
</template>
