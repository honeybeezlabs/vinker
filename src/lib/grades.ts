// Licence grades in plain words: what a held licence earns a student, what a class demands,
// and the ladder a student climbs. Pure helpers over the `paths` and `held` rows of student_overview.
import { t } from '@/i18n'
import { CATEGORY_NAMES, NEXT_CATEGORY, licenceTrack, type Track } from '@/lib/domain'
import { formatDate } from '@/lib/time'

export interface Path { held: string; min_lessons: number | null; required: boolean; months: number | null }
export interface Held { category: string; obtained_on: string }

/** The code as people write it: "C+E", and the tractor by its name, since "1" alone says nothing. */
export const categoryCode = (k: string) => (k === 'CE' ? 'C+E' : k === '1' ? CATEGORY_NAMES['1'] ?? k : k)

/** "2027-03-14" + 12 months → "2028-03-14" (day clamped to the month's end). */
export function addMonthsKey(key: string, months: number): string {
  const [y, m, d] = key.slice(0, 10).split('-').map(Number) as [number, number, number]
  const total = y * 12 + (m - 1) + months
  const ny = Math.floor(total / 12)
  const nm = total % 12
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate()
  return `${ny}-${String(nm + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`
}
export const formatDateKey = (key: string) => formatDate(`${key.slice(0, 10)}T12:00:00`)

/** "שנה" / "שנתיים" / "18 חודשים" — years when the months divide evenly. */
export function seniorityLabel(months: number): string {
  return months % 12 === 0 ? t('grades.time.years', { count: months / 12 }) : t('grades.time.months', { count: months })
}

/** Ministry ages are years.months: 16.9 is sixteen years and nine months. */
export function ministryAge(age: number | string | null | undefined): string {
  if (age == null || age === '') return ''
  const v = Number(age)
  const years = Math.floor(v)
  const months = Math.round((v - years) * 10)
  return months ? t('grades.time.ageWithMonths', { years, months }) : String(years)
}

export type PathState = 'met' | 'waiting' | 'missing'
export interface PathStatus extends Path {
  state: PathState
  /** The held licence it rests on, if any. */
  since: string | null
  /** When the seniority is (or was) reached. */
  metOn: string | null
}

/** How each path of a class stands for this student today. */
export function pathStatuses(paths: Path[], held: Held[], today: string): PathStatus[] {
  return paths.map((p) => {
    const candidates = p.held === 'ANY' ? held : held.filter((h) => h.category === p.held)
    if (!candidates.length) return { ...p, state: 'missing' as const, since: null, metOn: null }
    // The oldest licence reaches the seniority first.
    const since = candidates.map((h) => h.obtained_on.slice(0, 10)).sort()[0]!
    const metOn = p.months ? addMonthsKey(since, p.months) : since
    return { ...p, state: metOn <= today ? ('met' as const) : ('waiting' as const), since, metOn }
  })
}

/** The lowest minimum the held licences earn today, as student_overview computes it. */
export function reducedMinimum(paths: Path[], held: Held[], today: string): number | null {
  const mins = pathStatuses(paths, held, today).filter((p) => p.state === 'met' && p.min_lessons != null).map((p) => p.min_lessons!)
  return mins.length ? Math.min(...mins) : null
}

/** The licences a class demands (any one of them), with the earliest day the student meets one. */
export function precondition(paths: Path[], held: Held[], today: string) {
  const options = pathStatuses(paths.filter((p) => p.required), held, today)
  if (!options.length) return null
  const met = options.some((o) => o.state === 'met')
  const dates = options.filter((o) => o.metOn).map((o) => o.metOn!).sort()
  return { options, met, metOn: met ? null : dates[0] ?? null }
}

export type StepState = 'done' | 'current' | 'next' | 'missing'
export interface Step { category: string; state: StepState }

const LADDERS: Record<Track, string[]> = {
  moto: ['A2', 'A1', 'A'],
  heavy: ['B', 'C1', 'C', 'CE'],
  bus: ['B'],
  car: ['B'],
  tractor: ['1'],
}

/** The grades this student climbs, in order, with where they stand on each. */
export function gradeLadder(current: string, held: Held[], passed: boolean): { steps: Step[]; next: string[] } {
  const has = new Set(held.map((h) => h.category))
  const track = licenceTrack(current)
  const order = [...LADDERS[track]]
  // A bus licence may rest on a truck one; show the truck grades the student already holds.
  if (track === 'bus') for (const k of ['C1', 'C', 'CE']) if (has.has(k)) order.push(k)
  if (!order.includes(current)) order.push(current)
  const at = order.indexOf(current)
  const steps = order.map<Step>((category, i) => ({
    category,
    state: has.has(category) || (category === current && passed) ? 'done' : category === current ? 'current' : i > at ? 'next' : 'missing',
  }))
  // After the last step, the usual ways on (not ones already held).
  const next = order[order.length - 1] === current ? (NEXT_CATEGORY[current] ?? []).filter((k) => !has.has(k)) : []
  return { steps, next }
}
