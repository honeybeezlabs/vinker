<script setup lang="ts">
// A month on one page. Bars for lessons per day, the money, the tests, and exports.
import { computed, ref } from 'vue'
import { ChevronRight, ChevronLeft, Download, CalendarDays, UserPlus } from '@lucide/vue'
import { lessonsBetween, listStudents, monthlyReport } from '@/lib/api'
import { LESSON_KINDS, PAYMENT_METHODS, downloadText, formatMoney, toCsv, type LessonKind } from '@/lib/domain'
import { dateKey, formatMonth, formatTime, todayKey } from '@/lib/time'
import { isRtl, t } from '@/i18n'
import { useAsync } from '@/composables/useAsync'
import TopBar from '@/components/ui/TopBar.vue'
import EmptyState from '@/components/ui/EmptyState.vue'

const month = ref(todayKey().slice(0, 7))
const shift = (n: number) => {
  const [y, m] = month.value.split('-').map(Number) as [number, number]
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  month.value = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}
const nextMonthKey = computed(() => {
  const [y, m] = month.value.split('-').map(Number) as [number, number]
  const d = new Date(Date.UTC(y, m, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`
})
const report = useAsync(() => `i:report:${month.value}`, () => monthlyReport(`${month.value}-01`))
const r = computed(() => report.data.value)
const isCurrent = computed(() => month.value === todayKey().slice(0, 7))

const maxLessons = computed(() => Math.max(1, ...(r.value?.by_day ?? []).map((d) => d.lessons)))
const profit = computed(() => Number(r.value?.income ?? 0) - Number(r.value?.vehicle_costs ?? 0))
const methods = computed(() => Object.entries(r.value?.by_method ?? {}).sort((a, b) => Number(b[1]) - Number(a[1])))
const hover = ref<string | null>(null)
// A month with nothing in it: a page of zeros says nothing, so say what fills it instead.
const students = useAsync(() => 'i:students', listStudents)
const noStudents = computed(() => students.ready.value && !students.data.value?.length)
const emptyMonth = computed(() => {
  const x = r.value
  if (!x) return false
  return !x.lessons && !x.planned && !x.no_shows && !x.cancelled && !Number(x.charged) && !Number(x.income) && !Number(x.vehicle_costs)
    && !x.tests_pass && !x.tests_fail && !x.tests_planned && !x.new_students
})

async function exportLessons() {
  const rows = await lessonsBetween(`${month.value}-01`, nextMonthKey.value)
  const headers = (['date', 'time', 'student', 'kind', 'vehicle', 'status', 'price', 'result'] as const).map((k) => t(`reports.csv.${k}`))
  downloadText(`${t('reports.csv.file', { month: month.value })}.csv`, toCsv(
    headers,
    rows.map((l) => [dateKey(l.starts_at), formatTime(l.starts_at), l.student?.full_name, LESSON_KINDS[l.kind as LessonKind], l.vehicle?.name,
      t(l.status === 'cancelled' ? 'reports.csv.statusCancelled' : l.status === 'no_show' ? 'reports.csv.statusNoShow' : 'reports.csv.statusHeld'), l.price,
      l.result === 'pass' ? t('reports.csv.pass') : l.result === 'fail' ? t('reports.csv.fail') : '']),
  ))
}
</script>

<template>
  <main class="screen">
    <TopBar :title="t('reports.title')" back="/i/more" />

    <div class="mb-5 flex items-center justify-between rounded-full bg-paper-2 p-1">
      <button type="button" class="btn btn-ghost btn-icon" :aria-label="t('reports.prevMonth')" @click="shift(-1)"><ChevronRight :size="20" class="dir-icon" /></button>
      <p class="font-bold">{{ formatMonth(`${month}-15T12:00:00Z`) }}</p>
      <button type="button" class="btn btn-ghost btn-icon" :aria-label="t('reports.nextMonth')" :disabled="isCurrent" @click="shift(1)"><ChevronLeft :size="20" class="dir-icon" /></button>
    </div>

    <div v-if="report.loading.value || !r" class="grid gap-3" aria-busy="true"><div class="skeleton h-40 rounded-[1.5rem]" /><div class="skeleton h-32" /></div>
    <EmptyState v-else-if="emptyMonth" :key="`empty-${month}`" :title="t('start.empty.reportsTitle')" :text="noStudents ? t('dashboard.noStudents') : t('start.empty.reportsText')" data-testid="reports-empty">
      <RouterLink v-if="noStudents" to="/i/students" class="btn btn-plate btn-sm"><UserPlus :size="16" />{{ t('start.actions.addStudent') }}</RouterLink>
      <RouterLink v-else to="/i/calendar" class="btn btn-plate btn-sm"><CalendarDays :size="16" />{{ t('start.actions.openCalendar') }}</RouterLink>
    </EmptyState>
    <template v-else>
      <section :key="month" class="fade-up relative mb-5 overflow-hidden rounded-[1.5rem] bg-asphalt p-5 text-white" style="box-shadow: var(--shadow-ink)">
        <div class="relative flex items-end justify-between">
          <div><p class="text-xs font-bold text-white/60">{{ t('reports.income') }}</p><p class="num text-4xl font-bold leading-none">{{ formatMoney(r.income) }}</p></div>
          <div class="text-end"><p class="text-xs font-bold text-white/60">{{ t('reports.lessons') }}</p><p class="num text-4xl font-bold leading-none text-plate">{{ r.lessons }}</p></div>
        </div>
        <!-- one bar per day -->
        <div class="relative mt-5 flex h-20 items-end gap-[3px]" role="img" :aria-label="t('reports.barsAria', { count: r.lessons })">
          <div v-for="(d, i) in r.by_day" :key="d.day" class="bar flex-1 rounded-t-[3px]" :class="d.lessons ? (hover === d.day ? 'bg-white' : 'bg-plate') : 'bg-white/10'" :style="{ height: `${Math.max(4, (d.lessons / maxLessons) * 100)}%`, animationDelay: `${i * 12}ms` }" @pointerenter="hover = d.day" @pointerleave="hover = null" />
        </div>
        <div class="relative mt-2 flex justify-between text-[0.625rem] font-bold text-white/40"><span>1</span><span v-if="hover" class="text-white">{{ t('reports.dayLessons', { day: Number(hover.slice(8)), count: r.by_day.find((d) => d.day === hover)?.lessons ?? 0 }) }}</span><span>{{ r.by_day.length }}</span></div>
      </section>

      <section class="fade-up-2 mb-5 grid grid-cols-2 gap-2">
        <div class="card p-4"><p class="text-xs font-bold text-muted">{{ t('reports.charged') }}</p><p class="num mt-1 text-2xl font-bold">{{ formatMoney(r.charged) }}</p></div>
        <div class="card p-4"><p class="text-xs font-bold text-muted">{{ t('reports.profit') }}</p><p class="num mt-1 text-2xl font-bold" :class="profit < 0 ? 'text-danger' : 'text-brand'">{{ formatMoney(profit) }}</p></div>
        <div class="card p-4"><p class="text-xs font-bold text-muted">{{ t('reports.planned') }}</p><p class="num mt-1 text-2xl font-bold">{{ r.planned }}</p></div>
        <div class="card p-4"><p class="text-xs font-bold text-muted">{{ t('reports.newStudents') }}</p><p class="num mt-1 text-2xl font-bold">{{ r.new_students }}</p></div>
      </section>

      <section class="card fade-up-3 mb-5 divide-y divide-line overflow-hidden text-sm">
        <div class="row min-h-12 py-2"><span class="flex-1 font-bold">{{ t('reports.testsPass') }}</span><span class="num font-bold text-brand">{{ r.tests_pass }}</span></div>
        <div class="row min-h-12 py-2"><span class="flex-1 font-bold">{{ t('reports.testsFail') }}</span><span class="num font-bold">{{ r.tests_fail }}</span></div>
        <div class="row min-h-12 py-2"><span class="flex-1 font-bold">{{ t('reports.testsPlanned') }}</span><span class="num font-bold">{{ r.tests_planned }}</span></div>
        <div class="row min-h-12 py-2"><span class="flex-1 font-bold">{{ t('reports.noShows') }}</span><span class="num font-bold">{{ r.no_shows }}</span></div>
        <div class="row min-h-12 py-2"><span class="flex-1 font-bold">{{ t('reports.cancelled') }}</span><span class="num font-bold">{{ r.cancelled }}</span></div>
        <div class="row min-h-12 py-2"><span class="flex-1 font-bold">{{ t('reports.discounts') }}</span><span class="num font-bold">{{ formatMoney(r.discounts) }}</span></div>
        <div class="row min-h-12 py-2"><span class="flex-1 font-bold">{{ t('reports.vehicleCosts') }}</span><span class="num font-bold">{{ formatMoney(r.vehicle_costs) }}</span></div>
      </section>

      <section v-if="methods.length" class="fade-up-4 mb-5">
        <h2 class="h2 mb-2">{{ t('reports.byMethod') }}</h2>
        <div class="card grid gap-3 p-4">
          <div v-for="[m, total] in methods" :key="m">
            <div class="mb-1 flex justify-between text-sm"><span class="font-bold">{{ PAYMENT_METHODS[m] ?? m }}</span><span class="num font-bold">{{ formatMoney(total) }}</span></div>
            <div class="h-2 overflow-hidden rounded-full bg-paper-2"><div class="fill h-full rounded-full bg-brand" :style="{ width: `${(Number(total) / Math.max(1, Number(r.income))) * 100}%`, transformOrigin: isRtl ? 'right' : 'left' }" /></div>
          </div>
        </div>
      </section>

      <button type="button" class="btn btn-secondary btn-block" @click="exportLessons"><Download :size="18" />{{ t('reports.export') }}</button>
    </template>
  </main>
</template>

<style scoped>
.bar { animation: grow 560ms var(--ease-out-soft) both; transform-origin: bottom; transition: background-color var(--dur-fast); }
/* .fill grows from the inline start; its transform-origin is bound inline because it follows the language. */
.fill { animation: widen 700ms var(--ease-out-soft) both; }
@keyframes grow { from { transform: scaleY(0); } }
@keyframes widen { from { transform: scaleX(0); } }
@media (prefers-reduced-motion: reduce) { .bar, .fill { animation: none; } }
</style>
