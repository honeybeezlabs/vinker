// What needs the instructor's attention today, gathered from data the app already has:
// vehicle papers, students ready for a test, test results to enter, debts, birthdays.
import { computed } from 'vue'
import { t } from '@/i18n'
import { accounts, listStudents, listVehicles, readinessReport, testLessons } from '@/lib/api'
import { formatMoney } from '@/lib/domain'
import { todayKey } from '@/lib/time'
import { worstDoc, type DocState } from '@/lib/vehicleDocs'
import { useAsync } from './useAsync'
import { useAuthStore } from '@/stores/auth'

export interface Alert { id: string; tone: 'danger' | 'amber' | 'plate' | 'brand'; title: string; text: string; to: string }

// The paper's name and its state, in words that fit every vehicle (car, motorcycle, truck, bus, tractor).
const docLabel = (d: DocState) => t(`alerts.docs.${d.key}`)
function docText(d: DocState): string {
  if (d.days === null) return t('alerts.docMissing')
  if (d.days < 0) return t('alerts.docExpired', { count: -d.days })
  if (d.days === 0) return t('alerts.docToday')
  return t('alerts.docSoon', { count: d.days })
}

export function useAlerts() {
  const auth = useAuthStore()
  const vehicles = useAsync(() => 'i:vehicles', listVehicles)
  const readiness = useAsync(() => 'i:readiness', readinessReport)
  const tests = useAsync(() => 'i:lessons:tests', testLessons)
  const money = useAsync(() => 'i:accounts', accounts)
  const students = useAsync(() => 'i:students', listStudents)
  const today = todayKey()

  const alerts = computed<Alert[]>(() => {
    const out: Alert[] = []
    // No lesson price: lessons that happen carry no charge, so no debt is ever recorded. Only for
    // whoever sets the price (an employee's prices are the school's).
    const priceOwner = auth.employedAt === null || auth.acting
    if (priceOwner && auth.currentInstructor && Number(auth.currentInstructor.lesson_price ?? 0) <= 0 && (students.data.value ?? []).some((s) => !s.is_demo)) {
      out.push({ id: 'no-price', tone: 'danger', title: t('alerts.noPriceTitle'), text: t('alerts.noPriceText'), to: '/i/settings/prices' })
    }
    // listVehicles also returns school vehicles shared by others; their papers are their owner's job.
    for (const v of (vehicles.data.value ?? []).filter((x) => x.instructor_id === auth.instructorId)) {
      if (!v.active) continue
      const d = worstDoc(v, today)
      if (d) out.push({ id: `v-${v.id}`, tone: d.tone === 'expired' ? 'danger' : 'amber', title: t('alerts.vehicleDoc', { vehicle: v.name, doc: docLabel(d) }), text: docText(d), to: `/i/vehicles/${v.id}` })
    }
    const now = Date.now()
    const awaiting = (tests.data.value ?? []).filter((l) => new Date(l.starts_at).getTime() <= now && !l.result && l.status === 'scheduled')
    if (awaiting.length) out.push({
      id: 'await', tone: 'amber',
      title: awaiting.length === 1 ? t('alerts.awaitingOne', { name: awaiting[0]!.student?.full_name ?? '' }) : t('alerts.awaitingMany', { count: awaiting.length }),
      text: t('alerts.awaitingText'), to: '/i/tests',
    })
    for (const r of readiness.data.value ?? []) {
      if (r.ready && !r.next_test_at) out.push({ id: `r-${r.student_id}`, tone: 'plate', title: t('alerts.readyTitle', { name: r.full_name }), text: t('alerts.readyText'), to: `/i/students/${r.student_id}?tab=test` })
    }
    const debts = (money.data.value ?? []).filter((a) => Number(a.balance) < 0)
    if (debts.length) out.push({
      id: 'debts', tone: 'danger',
      title: debts.length === 1 ? t('alerts.debtOne', { name: debts[0]!.full_name ?? '' }) : t('alerts.debtMany', { count: debts.length }),
      text: formatMoney(debts.reduce((n, a) => n - Number(a.balance), 0)), to: '/i/finance',
    })
    for (const s of students.data.value ?? []) {
      if (s.status === 'active' && s.birth_date && s.birth_date.slice(5) === today.slice(5)) out.push({ id: `b-${s.id}`, tone: 'brand', title: t('alerts.birthdayTitle', { name: s.full_name }), text: t('alerts.birthdayText'), to: `/i/students/${s.id}` })
    }
    return out
  })
  return { alerts }
}
