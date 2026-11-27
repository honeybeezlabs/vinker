<script setup lang="ts">
// "Where am I?" in one screen: lessons toward the test, the requirements, the learning goals,
// what the instructor wrote after each lesson, and the account.
import { computed, ref, watch } from 'vue'
import { Award, ChevronLeft } from '@lucide/vue'
import { t } from '@/i18n'
import { pastLessons, studentOverview, type LessonWithStudent } from '@/lib/api'
import { LESSON_KINDS, balanceLabel, formatMoney, type LessonKind } from '@/lib/domain'
import { formatDate, formatDayLong, formatDayShort, formatTime, lessonsCount, relativeDayLabel } from '@/lib/time'
import { humanError } from '@/lib/errors'
import { useAsync, invalidate } from '@/composables/useAsync'
import { useStudentContext } from '@/composables/useStudentContext'
import { useToast } from '@/composables/useToast'
import SegTabs from '@/components/ui/SegTabs.vue'
import ProgressRing from '@/components/ui/ProgressRing.vue'
import RequirementsList from '@/components/RequirementsList.vue'
import SkillsList from '@/components/SkillsList.vue'
import AgeGate from '@/components/AgeGate.vue'
import LessonSheet from '@/components/student/LessonSheet.vue'
import TranslateText from '@/components/messages/TranslateText.vue'

const toast = useToast()
const { instructor, ensure } = useStudentContext()
void ensure()
const overview = useAsync(() => 'student:overview', () => studentOverview())
const past = useAsync(() => 'student:past', () => pastLessons())
watch(() => [overview.error.value, past.error.value], ([a, b]) => { const e = a ?? b; if (e) toast.error(humanError(e)) })
const o = computed(() => overview.data.value)
const tab = ref<'road' | 'skills' | 'summaries'>('road')
const detail = ref<LessonWithStudent | null>(null)

function openSummary(e: MouseEvent, l: LessonWithStudent) {
  const hit = (e.target as HTMLElement).closest('a, button')
  if (hit && !hit.matches('[data-open-summary]')) return
  detail.value = l
}
const openReqs = computed(() => (o.value?.requirements ?? []).filter((r) => !r.done).length)
const mastered = computed(() => (o.value?.skills ?? []).filter((s) => s.level === 3).length)
const summaries = computed(() => (past.data.value ?? []).filter((l) => l.summary || l.result))
const balance = computed(() => balanceLabel(o.value?.account.balance ?? 0))
const headline = computed(() => {
  if (!o.value) return ''
  if (o.value.status === 'passed') return t('student.progress.passed')
  if (o.value.next_test_at) return t('student.progress.testSet')
  if (o.value.ready) return t('student.progress.ready')
  const left = o.value.target - o.value.lessons_done
  return left > 0 ? t('student.progress.lessonsLeft', { lessons: lessonsCount(left) }) : t('student.progress.reqsLeft', { count: openReqs.value })
})
</script>

<template>
  <main class="screen">
    <h1 class="h1 mb-5">{{ t('student.progress.title') }}</h1>

    <div v-if="overview.loading.value || !o" class="grid gap-3" aria-busy="true"><div class="skeleton h-44 rounded-[1.5rem]" /><div class="skeleton h-10 rounded-full" /><div class="skeleton h-40" /></div>
    <template v-else>
      <section class="fade-up relative mb-5 overflow-hidden rounded-[1.5rem] bg-asphalt p-5 text-white" style="box-shadow: var(--shadow-ink)" data-testid="progress-hero">
        <div class="relative flex items-center gap-5">
          <ProgressRing :value="o.lessons_done" :target="o.target" :size="124" :stroke="10" dark :label="t('student.progress.ringLabel')" />
          <div class="min-w-0 flex-1">
            <p class="text-xs font-bold text-white/60">{{ t('student.home.road') }}</p>
            <p class="mt-1 text-2xl font-bold leading-tight">{{ headline }}</p>
            <p v-if="o.next_test_at" class="mt-2 inline-flex items-center gap-1.5 rounded-full bg-plate px-3 py-1 text-sm font-bold text-ink"><Award :size="15" />{{ formatDayShort(o.next_test_at) }} · {{ formatTime(o.next_test_at) }}</p>
          </div>
        </div>
        <div class="lane relative my-4" aria-hidden="true" />
        <div class="relative grid grid-cols-3 text-center">
          <div><p class="num text-xl font-bold">{{ o.requirements.length - openReqs }}/{{ o.requirements.length }}</p><p class="text-[0.6875rem] font-bold text-white/55">{{ t('student.progress.reqs') }}</p></div>
          <div class="border-x border-white/10"><p class="num text-xl font-bold">{{ mastered }}/{{ o.skills.length }}</p><p class="text-[0.6875rem] font-bold text-white/55">{{ t('student.progress.mastered') }}</p></div>
          <div><p class="num text-xl font-bold" :class="balance.tone === 'debt' ? 'text-[#ff8a85]' : balance.tone === 'credit' ? 'text-plate' : ''">{{ formatMoney(Math.abs(Number(o.account.balance))) }}</p><p class="text-[0.6875rem] font-bold text-white/55">{{ balance.tone === 'debt' ? t('student.progress.toPay') : balance.tone === 'credit' ? t('student.progress.credit') : t('student.progress.even') }}</p></div>
        </div>
      </section>

      <SegTabs v-model="tab" :tabs="[{ key: 'road', label: t('student.progress.reqs'), badge: openReqs }, { key: 'skills', label: t('student.progress.goals') }, { key: 'summaries', label: t('student.progress.summaries'), badge: summaries.length }]" class="mb-5" />

      <div v-if="tab === 'road'" class="grid gap-4">
        <RequirementsList :items="o.requirements" :lessons-done="o.lessons_done" :target="o.target" />
        <AgeGate :min-age="o.min_age_test" :reached-on="o.test_age_date" />
        <p class="text-xs leading-relaxed text-muted">{{ t('student.progress.updatedBy', { name: instructor?.full_name ?? t('student.instructorFallback') }) }}</p>
        <section v-if="o.tests.length">
          <h2 class="h2 mb-2">{{ t('student.progress.tests') }}</h2>
          <div class="card overflow-hidden">
            <div v-for="x in o.tests" :key="x.id" class="row">
              <span class="tag" :class="x.kind === 'test' ? 'tag-plate' : 'tag-brand'">{{ LESSON_KINDS[x.kind] }}</span>
              <span class="num flex-1 font-bold">{{ formatDate(x.starts_at) }}</span>
              <span class="tag" :class="x.result === 'pass' ? 'tag-brand' : x.result === 'fail' ? 'tag-danger' : 'tag-muted'">{{ x.result === 'pass' ? t('student.result.pass') : x.result === 'fail' ? t('student.result.fail') : new Date(x.starts_at) > new Date() ? relativeDayLabel(x.starts_at) : t('student.result.waiting') }}</span>
            </div>
          </div>
        </section>
      </div>

      <div v-else-if="tab === 'skills'">
        <SkillsList :skills="o.skills" />
      </div>

      <div v-else class="grid gap-2">
        <!-- a tap anywhere opens the lesson, except on the translate action under the summary -->
        <article v-for="l in summaries" :key="l.id" class="card card-press cursor-pointer p-4" data-testid="summary-card" @click="openSummary($event, l)">
          <button type="button" class="flex w-full items-center gap-2 text-start" data-open-summary>
            <span class="num flex-1 text-sm font-bold text-muted">{{ formatDayLong(l.starts_at) }}</span>
            <span v-if="l.kind !== 'lesson'" class="tag" :class="l.result === 'fail' ? 'tag-danger' : 'tag-plate'">{{ LESSON_KINDS[l.kind as LessonKind] }}<template v-if="l.result"> · {{ l.result === 'pass' ? t('student.result.pass') : t('student.result.fail') }}</template></span>
            <ChevronLeft :size="16" class="dir-icon text-line-2" />
          </button>
          <TranslateText v-if="l.summary" :text="l.summary" class="mt-1.5" />
        </article>
        <p v-if="!summaries.length" class="rounded-2xl border border-dashed border-line-2 px-5 py-8 text-sm text-muted">{{ t('student.progress.summariesEmpty') }}</p>
      </div>
    </template>

    <LessonSheet :open="!!detail" :lesson="detail" @close="detail = null" @changed="invalidate('student:')" />
  </main>
</template>

