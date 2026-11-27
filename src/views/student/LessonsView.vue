<script setup lang="ts">
// The student's lessons as one road: what's ahead, and the road already driven.
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { CalendarPlus } from '@lucide/vue'
import { t } from '@/i18n'
import { onLessonsChange, pastLessons, upcomingLessons, type LessonWithStudent } from '@/lib/api'
import { LESSON_KINDS, type LessonKind } from '@/lib/domain'
import { humanError } from '@/lib/errors'
import { formatDayLong, relativeDayLabel } from '@/lib/time'
import { useAsync, invalidate } from '@/composables/useAsync'
import { useStudentContext } from '@/composables/useStudentContext'
import { useToast } from '@/composables/useToast'
import RoadTimeline from '@/components/calendar/RoadTimeline.vue'
import LessonSheet from '@/components/student/LessonSheet.vue'
import EmptyState from '@/components/ui/EmptyState.vue'

const toast = useToast()
const { ensure } = useStudentContext()
const tab = ref<'upcoming' | 'past'>('upcoming')
const upcoming = useAsync(() => 'student:upcoming:all', () => upcomingLessons())
const past = useAsync(() => 'student:past', () => pastLessons())
const current = computed(() => (tab.value === 'upcoming' ? upcoming : past))
const items = computed(() => current.value.data.value ?? [])
const detail = ref<LessonWithStudent | null>(null)

watch(() => [upcoming.error.value, past.error.value], ([a, b]) => { const e = a ?? b; if (e) toast.error(humanError(e)) })
const stops = computed(() => items.value.map((l) => ({
  id: l.id, startsAt: l.starts_at, endsAt: l.ends_at,
  title: tab.value === 'upcoming' ? relativeDayLabel(l.starts_at) : formatDayLong(l.starts_at),
  subtitle: tab.value === 'upcoming' ? formatDayLong(l.starts_at) : l.summary ?? undefined,
  status: l.status,
  tag: l.kind === 'lesson' ? undefined : LESSON_KINDS[l.kind as LessonKind],
  highlight: l.kind === 'test',
})))

let unsub: (() => void) | null = null
onMounted(() => { void ensure(); unsub = onLessonsChange(() => invalidate('student:')) })
onUnmounted(() => unsub?.())
</script>

<template>
  <main class="screen">
    <h1 class="h1 mb-4">{{ t('student.lessons.title') }}</h1>
    <div class="relative mb-6 grid grid-cols-2 rounded-full bg-paper-2 p-1" role="tablist" :aria-label="t('student.lessons.title')">
      <span class="seg-pill absolute bottom-1 top-1 w-[calc(50%-0.25rem)] rounded-full bg-surface shadow-card" :style="{ insetInlineStart: tab === 'upcoming' ? '0.25rem' : 'calc(50% + 0rem)' }" aria-hidden="true" />
      <button v-for="k in (['upcoming', 'past'] as const)" :key="k" type="button" role="tab" :aria-selected="tab === k" class="relative z-10 rounded-full py-2.5 text-sm font-bold transition-colors" :class="tab === k ? 'text-ink' : 'text-muted'" @click="tab = k">{{ k === 'upcoming' ? t('student.lessons.upcoming') : t('student.lessons.past') }}</button>
    </div>

    <div v-if="current.loading.value" class="grid gap-2" aria-busy="true"><div class="skeleton h-16" /><div class="skeleton h-16" /><div class="skeleton h-16" /></div>
    <RoadTimeline v-else-if="stops.length" :key="tab" :stops="stops" @select="(s) => (detail = items.find((l) => l.id === s.id) ?? null)" />
    <EmptyState v-else :title="tab === 'upcoming' ? t('student.lessons.emptyUpcoming') : t('student.lessons.emptyPast')" :text="tab === 'upcoming' ? t('student.lessons.emptyUpcomingText') : t('student.lessons.emptyPastText')">
      <RouterLink v-if="tab === 'upcoming'" to="/s/book" class="btn btn-plate btn-sm"><CalendarPlus :size="16" />{{ t('student.home.book') }}</RouterLink>
    </EmptyState>

    <LessonSheet :open="!!detail" :lesson="detail" @close="detail = null" @changed="invalidate('student:')" />
  </main>
</template>

<style scoped>
.seg-pill { transition: inset-inline-start 300ms var(--ease-spring); }
@media (prefers-reduced-motion: reduce) { .seg-pill { transition: none; } }
</style>
