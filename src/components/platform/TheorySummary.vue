<script setup lang="ts">
// The instructor's look at a student's theory practice: a one-line verdict, the best mock exam,
// and the last rounds. Read-only; the student practises in their own app.
import { computed, watch } from 'vue'
import { BookOpenCheck, Trophy } from '@lucide/vue'
import { t } from '@/i18n'
import { theoryTag } from '@/lib/domain'
import { listTheoryAttempts } from '@/lib/platform'
import { EXAM_PASS_MARK, EXAM_QUESTIONS, bestMock, isMock, passedMock, theoryVerdict } from '@/lib/theory'
import { humanError } from '@/lib/errors'
import { formatDate, formatDayShort } from '@/lib/time'
import { useAsync } from '@/composables/useAsync'
import { useToast } from '@/composables/useToast'

const props = defineProps<{ studentId: string; category: string }>()
const toast = useToast()
const tag = computed(() => theoryTag(props.category))
const attempts = useAsync(() => `i:theory:${props.studentId}`, () => listTheoryAttempts(props.studentId, 30))
watch(() => attempts.error.value, (e) => e && toast.error(humanError(e)))

// Rounds for the class being taught now (an earlier class's bank is a different test).
const rounds = computed(() => (attempts.data.value ?? []).filter((a) => a.category === tag.value))
const best = computed(() => bestMock(rounds.value))
const last = computed(() => rounds.value.slice(0, 5))
const verdict = computed(() => theoryVerdict(rounds.value))
const lastMock = computed(() => rounds.value.find(isMock) ?? null)
const verdictText = computed(() => t(`theory.summary.verdict.${verdict.value}`, { n: lastMock.value?.correct ?? 0, total: EXAM_QUESTIONS, pass: EXAM_PASS_MARK }))
const minutes = (s: number | null) => (s ? Math.max(1, Math.round(s / 60)) : null)
</script>

<template>
  <section data-testid="theory-summary">
    <h2 class="h2 mb-2 flex items-center gap-2"><BookOpenCheck :size="18" class="text-muted" />{{ t('theory.summary.title') }}</h2>

    <div v-if="attempts.loading.value" class="skeleton h-28" aria-busy="true" />

    <p v-else-if="!rounds.length" class="rounded-2xl border border-dashed border-line-2 px-4 py-4 text-sm text-muted">{{ t('theory.summary.empty') }}</p>

    <div v-else class="card overflow-hidden">
      <div class="flex items-start gap-3 p-4">
        <span class="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" :class="verdict === 'ready' ? 'bg-brand' : verdict === 'close' ? 'bg-plate-2' : verdict === 'notYet' ? 'bg-danger' : 'bg-line-2'" aria-hidden="true" />
        <p class="min-w-0 flex-1 font-semibold leading-snug" data-testid="theory-summary-verdict">{{ verdictText }}</p>
      </div>

      <div v-if="best" class="row bg-paper">
        <Trophy :size="18" class="shrink-0 text-muted" />
        <div class="min-w-0 flex-1">
          <p class="text-xs font-semibold text-muted">{{ t('theory.summary.best') }}</p>
          <p class="text-sm">{{ formatDayShort(best.created_at) }}<template v-if="minutes(best.seconds)"> · {{ t('theory.summary.minutes', { count: minutes(best.seconds)! }) }}</template></p>
        </div>
        <span class="num text-lg font-bold" dir="ltr">{{ best.correct }}/{{ best.total }}</span>
        <span class="tag" :class="passedMock(best) ? 'tag-brand' : 'tag-amber'">{{ passedMock(best) ? t('theory.summary.passed') : t('theory.summary.below') }}</span>
      </div>

      <div v-for="a in last" :key="a.id" class="row">
        <span class="tag" :class="isMock(a) ? 'tag-plate' : 'tag-muted'">{{ isMock(a) ? t('theory.summary.mock') : t('theory.summary.practice') }}</span>
        <span class="num min-w-0 flex-1 text-sm text-muted">{{ formatDate(a.created_at) }}</span>
        <span class="num text-sm font-bold" dir="ltr">{{ a.correct }}/{{ a.total }}</span>
        <span class="num w-11 text-end text-xs font-semibold" :class="a.correct / a.total >= EXAM_PASS_MARK / EXAM_QUESTIONS ? 'text-brand-700' : 'text-muted'">{{ Math.round((a.correct / a.total) * 100) }}%</span>
      </div>
    </div>
  </section>
</template>
