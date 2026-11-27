<script setup lang="ts">
// Tests in two views: who is ready (the pre-test requirements report), and the test list
// (who is tested this month, results, pass rate).
import { computed, ref } from 'vue'
import { t } from '@/i18n'
import { Plus, Check, Minus, ChevronLeft, Download, UserPlus } from '@lucide/vue'
import { listStudents, readinessReport, testLessons, type LessonWithStudent } from '@/lib/api'
import { LESSON_KINDS, LICENCE_CATEGORIES, REQUIREMENTS, downloadText, toCsv, type LessonKind, type RequirementKey } from '@/lib/domain'
import { dateKey, formatDate, formatDayLong, formatMonth, formatTime, todayKey } from '@/lib/time'
import { useAsync, invalidate } from '@/composables/useAsync'
import { useCountUp } from '@/composables/useCountUp'
import SegTabs from '@/components/ui/SegTabs.vue'
import PlateAvatar from '@/components/ui/PlateAvatar.vue'
import LessonFormSheet from '@/components/instructor/LessonFormSheet.vue'
import LessonDetailSheet from '@/components/instructor/LessonDetailSheet.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import SampleDataButton from '@/components/pilot/SampleDataButton.vue'

const tab = ref<'ready' | 'tests'>('ready')
const readiness = useAsync(() => 'i:readiness', readinessReport)
const tests = useAsync(() => 'i:lessons:tests', testLessons)
// The report lists active students only; "nobody yet" is for an account with no students at all.
const students = useAsync(() => 'i:students', listStudents)
const noStudents = computed(() => students.ready.value && !students.data.value?.length)

// The grade requirement (time held on the previous class) only applies to some classes:
// the report sends grade_ok = null when it does not, and then the cell is left out.
type Col = 'form_ok' | 'eye_ok' | 'theory_ok' | 'lessons_ok' | 'internal_ok' | 'fee_ok' | 'grade_ok'
const KEYS: Array<{ key: RequirementKey; col: Col }> = [
  { key: 'form', col: 'form_ok' }, { key: 'eye', col: 'eye_ok' }, { key: 'theory', col: 'theory_ok' },
  { key: 'lessons', col: 'lessons_ok' }, { key: 'internal', col: 'internal_ok' }, { key: 'fee', col: 'fee_ok' }, { key: 'grade', col: 'grade_ok' },
]
const rows = computed(() => readiness.data.value ?? [])
type Row = (typeof rows.value)[number]
const ready = computed(() => rows.value.filter((r) => r.ready))
const notReady = computed(() => rows.value.filter((r) => !r.ready))
const applies = (r: Row, k: (typeof KEYS)[number]) => (r[k.col] as boolean | null) !== null
const keysFor = (r: Row) => KEYS.filter((k) => applies(r, k))
const missing = (r: Row) => keysFor(r).filter((k) => !r[k.col]).length
const short = (k: RequirementKey) => t(`tests.short.${k}`)
const yesNo = (v: boolean) => (v ? t('common.actions.yes') : t('common.actions.no'))

const now = new Date()
const monthKey = todayKey().slice(0, 7)
const all = computed(() => tests.data.value ?? [])
const upcoming = computed(() => all.value.filter((l) => new Date(l.starts_at) > now).reverse())
const awaiting = computed(() => all.value.filter((l) => new Date(l.starts_at) <= now && !l.result && l.status === 'scheduled'))
const done = computed(() => all.value.filter((l) => l.result))
const licenceDone = computed(() => done.value.filter((l) => l.kind === 'test'))
const passRate = computed(() => (licenceDone.value.length ? Math.round((licenceDone.value.filter((l) => l.result === 'pass').length / licenceDone.value.length) * 100) : 0))
const thisMonth = computed(() => all.value.filter((l) => l.kind === 'test' && dateKey(l.starts_at).startsWith(monthKey)).length)
const rate = useCountUp(() => passRate.value)
const readyCount = useCountUp(() => ready.value.length)
const monthCount = useCountUp(() => thisMonth.value)

const addKind = ref<LessonKind | null>(null)
const addStudent = ref<string | null>(null)
const detail = ref<LessonWithStudent | null>(null)
const reschedule = ref<LessonWithStudent | null>(null)
const refresh = () => { invalidate('i:readiness'); invalidate('i:lessons'); invalidate('i:student') }
function book(kind: LessonKind, studentId: string | null = null) { addStudent.value = studentId; addKind.value = kind }

function exportCsv() {
  const csv = toCsv(
    [t('tests.csv.name'), t('tests.csv.category'), t('tests.csv.lessons'), t('tests.csv.target'), ...KEYS.map((k) => REQUIREMENTS[k.key].title), t('tests.csv.ready'), t('tests.csv.nextTest')],
    rows.value.map((r) => [r.full_name, r.licence_category, r.lessons_done, r.target, ...KEYS.map((k) => (applies(r, k) ? yesNo(r[k.col]) : t('tests.csv.notRequired'))), yesNo(r.ready), r.next_test_at ? formatDate(r.next_test_at) : '']),
  )
  downloadText(`${t('tests.csv.filename')}-${todayKey()}.csv`, csv)
}
</script>

<template>
  <main class="screen">
    <header class="mb-4 flex items-center justify-between">
      <h1 class="h1">{{ t('tests.title') }}</h1>
      <button type="button" class="btn btn-plate btn-icon" :aria-label="t('tests.bookTest')" @click="book('test')"><Plus :size="24" :stroke-width="2.6" /></button>
    </header>

    <section class="fade-up mb-5 grid grid-cols-3 overflow-hidden rounded-[1.25rem] bg-asphalt text-center text-white" style="box-shadow: var(--shadow-ink)">
      <div class="px-2 py-3.5"><p class="num text-2xl font-bold leading-none text-plate">{{ readyCount }}</p><p class="mt-1 text-[0.6875rem] font-bold text-white/55">{{ t('tests.stats.ready') }}</p></div>
      <div class="border-x border-white/10 px-2 py-3.5"><p class="num text-2xl font-bold leading-none">{{ monthCount }}</p><p class="mt-1 text-[0.6875rem] font-bold text-white/55">{{ t('tests.stats.month', { month: formatMonth(new Date()).split(' ')[0] }) }}</p></div>
      <div class="px-2 py-3.5"><p class="num text-2xl font-bold leading-none" dir="ltr">{{ rate }}%</p><p class="mt-1 text-[0.6875rem] font-bold text-white/55">{{ t('tests.stats.passRate') }}</p></div>
    </section>

    <SegTabs v-model="tab" :tabs="[{ key: 'ready', label: t('tests.tabs.ready'), badge: ready.length }, { key: 'tests', label: t('tests.tabs.list'), badge: awaiting.length }]" class="mb-5" />

    <!-- ============ readiness report -->
    <template v-if="tab === 'ready'">
      <div v-if="readiness.loading.value" class="grid gap-3" aria-busy="true"><div class="skeleton h-28" /><div class="skeleton h-28" /></div>
      <template v-else-if="rows.length">
        <section v-if="ready.length" class="mb-6">
          <h2 class="h2 mb-2">{{ t('tests.ready.title') }}</h2>
          <div class="stagger grid gap-2">
            <div v-for="r in ready" :key="r.student_id" class="card flex items-center gap-3 border-s-4 border-plate p-4" data-testid="ready-student">
              <PlateAvatar :name="r.full_name" :size="44" joined />
              <RouterLink :to="{ path: `/i/students/${r.student_id}`, query: { tab: 'test' } }" class="min-w-0 flex-1">
                <span class="clamp-2 font-bold">{{ r.full_name }}</span>
                <span class="block text-sm text-muted">
                  <template v-if="r.next_test_at">{{ t('tests.ready.testOn', { date: formatDate(r.next_test_at), time: formatTime(r.next_test_at) }) }}</template>
                  <template v-else>{{ t('tests.ready.notBooked') }}</template>
                </span>
              </RouterLink>
              <button v-if="!r.next_test_at" type="button" class="btn btn-plate btn-sm shrink-0" @click="book('test', r.student_id)">{{ t('tests.bookTest') }}</button>
              <span v-else class="tag tag-plate shrink-0">{{ t('tests.ready.booked') }}</span>
            </div>
          </div>
        </section>

        <section>
          <div class="mb-2 flex items-center justify-between">
            <h2 class="h2">{{ t('tests.onTheWay') }} <span class="font-semibold text-muted">· {{ notReady.length }}</span></h2>
            <button type="button" class="btn btn-ghost btn-sm" @click="exportCsv"><Download :size="15" />{{ t('tests.export') }}</button>
          </div>
          <div class="stagger grid gap-2">
            <RouterLink v-for="r in notReady" :key="r.student_id" :to="{ path: `/i/students/${r.student_id}`, query: { tab: 'test' } }" class="card card-press block p-4">
              <div class="flex items-center gap-3">
                <span class="min-w-0 flex-1">
                  <span class="clamp-2 font-bold">{{ r.full_name }}</span>
                  <span class="block text-sm text-muted">{{ LICENCE_CATEGORIES[r.licence_category]?.split(' · ')[0] }} · {{ t('tests.progressLine', { done: r.lessons_done, target: r.target }) }} · {{ t('tests.missing', { count: missing(r) }) }}</span>
                </span>
                <ChevronLeft :size="18" class="dir-icon shrink-0 text-line-2" />
              </div>
              <div class="mt-3 grid gap-1" :style="{ gridTemplateColumns: `repeat(${keysFor(r).length}, minmax(0, 1fr))` }">
                <div v-for="k in keysFor(r)" :key="k.key" class="rounded-lg py-1.5 text-center" :class="r[k.col] ? 'bg-brand-50 text-brand' : 'bg-paper-2 text-muted'">
                  <component :is="r[k.col] ? Check : Minus" :size="14" :stroke-width="3" class="mx-auto" />
                  <span class="mt-0.5 block text-[0.625rem] font-bold leading-tight break-words">{{ short(k.key) }}</span>
                </div>
              </div>
            </RouterLink>
          </div>
        </section>
      </template>
      <EmptyState v-else-if="!noStudents" :title="t('tests.ready.emptyTitle')" :text="t('tests.ready.emptyText')" />
      <EmptyState v-else :title="t('start.empty.testsTitle')" :text="t('start.empty.testsText')" data-testid="tests-empty">
        <div class="flex flex-wrap justify-center gap-2">
          <RouterLink to="/i/students" class="btn btn-plate btn-sm"><UserPlus :size="16" />{{ t('start.actions.addStudent') }}</RouterLink>
          <SampleDataButton />
        </div>
      </EmptyState>
    </template>

    <!-- ============ test list -->
    <template v-else>
      <div class="mb-4 flex gap-2">
        <button type="button" class="btn btn-secondary btn-sm" @click="book('internal_test')"><Plus :size="14" />{{ LESSON_KINDS.internal_test }}</button>
        <button type="button" class="btn btn-secondary btn-sm" @click="book('test')"><Plus :size="14" />{{ LESSON_KINDS.test }}</button>
      </div>
      <div v-if="tests.loading.value" class="grid gap-2" aria-busy="true"><div class="skeleton h-16" /><div class="skeleton h-16" /></div>
      <template v-else-if="all.length">
        <section v-if="awaiting.length" class="mb-6">
          <h2 class="h2 mb-2">{{ t('tests.list.awaiting') }}</h2>
          <div class="card overflow-hidden border-s-4 border-amber">
            <button v-for="l in awaiting" :key="l.id" type="button" class="row w-full text-start" @click="detail = l">
              <span class="tag" :class="l.kind === 'test' ? 'tag-plate' : 'tag-brand'">{{ LESSON_KINDS[l.kind as LessonKind] }}</span>
              <span class="min-w-0 flex-1 clamp-2 font-bold">{{ l.student?.full_name }}</span>
              <span class="num text-sm text-muted">{{ formatDate(l.starts_at) }}</span>
              <span class="btn btn-secondary btn-sm">{{ t('tests.list.enterResult') }}</span>
            </button>
          </div>
        </section>
        <section v-if="upcoming.length" class="mb-6">
          <h2 class="h2 mb-2">{{ t('tests.list.upcoming') }}</h2>
          <div class="card overflow-hidden">
            <button v-for="l in upcoming" :key="l.id" type="button" class="row w-full text-start" @click="detail = l">
              <span class="tag" :class="l.kind === 'test' ? 'tag-plate' : 'tag-brand'">{{ LESSON_KINDS[l.kind as LessonKind] }}</span>
              <span class="min-w-0 flex-1"><span class="clamp-2 font-bold">{{ l.student?.full_name }}</span><span class="block text-sm text-muted">{{ formatDayLong(l.starts_at) }}<template v-if="l.vehicle"> · {{ l.vehicle.name }}</template></span></span>
              <span class="num font-bold">{{ formatTime(l.starts_at) }}</span>
            </button>
          </div>
        </section>
        <section v-if="done.length">
          <h2 class="h2 mb-2">{{ t('tests.list.results') }}</h2>
          <div class="card overflow-hidden">
            <button v-for="l in done" :key="l.id" type="button" class="row w-full text-start" @click="detail = l">
              <span class="min-w-0 flex-1">
                <span class="clamp-2 font-bold">{{ l.student?.full_name }}</span>
                <span class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                  <span class="tag" :class="l.kind === 'test' ? 'tag-plate' : 'tag-brand'">{{ LESSON_KINDS[l.kind as LessonKind] }}</span>
                  <span class="num">{{ formatDate(l.starts_at) }}</span>
                </span>
              </span>
              <span class="tag" :class="l.result === 'pass' ? 'tag-brand' : 'tag-danger'">{{ l.result === 'pass' ? t('lessonDetail.pass') : t('lessonDetail.fail') }}</span>
            </button>
          </div>
        </section>
      </template>
      <EmptyState v-else :title="t('tests.list.emptyTitle')" :text="t('tests.list.emptyText')">
        <button v-if="rows.length" type="button" class="btn btn-plate btn-sm" @click="book('internal_test')"><Plus :size="16" :stroke-width="2.6" />{{ LESSON_KINDS.internal_test }}</button>
        <RouterLink v-else to="/i/students" class="btn btn-plate btn-sm"><UserPlus :size="16" />{{ t('start.actions.addStudent') }}</RouterLink>
      </EmptyState>
    </template>

    <LessonFormSheet :open="!!addKind" :kind="addKind" :student-id="addStudent" @close="addKind = null" @saved="refresh" />
    <LessonFormSheet :open="!!reschedule" :lesson="reschedule" @close="reschedule = null" @saved="refresh" />
    <LessonDetailSheet :open="!!detail" :lesson="detail" @close="detail = null" @changed="refresh" @reschedule="(l) => { detail = null; reschedule = l }" />
  </main>
</template>
