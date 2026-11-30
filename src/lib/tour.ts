// The welcome tour: a short walk over the real screens, one stop per tab, for instructors and
// students. It starts by itself once per person (remembered on the profile), and settings can run it
// again. Each stop names the route it lives on and the element it lights (a `data-tour` value);
// a stop with no target is a centred card (the hello and the goodbye).
import { reactive } from 'vue'

export type TourRole = 'instructor' | 'student'

export interface TourStop {
  /** i18n key under `tour.<role>.` holding `title` and `text`. */
  id: string
  /** Where the stop happens; the tour navigates there first. */
  route: string
  /** `data-tour` value of the element to light, or null for a centred card. */
  target: string | null
}

export const TOUR_STOPS: Record<TourRole, TourStop[]> = {
  instructor: [
    { id: 'hello', route: '/i', target: null },
    { id: 'today', route: '/i', target: 'tab-today' },
    { id: 'calendar', route: '/i/calendar', target: 'tab-calendar' },
    { id: 'students', route: '/i/students', target: 'tab-students' },
    { id: 'tests', route: '/i/tests', target: 'tab-tests' },
    { id: 'more', route: '/i/more', target: 'tab-more' },
    { id: 'done', route: '/i', target: null },
  ],
  student: [
    { id: 'hello', route: '/s', target: null },
    { id: 'home', route: '/s', target: 'tab-home' },
    { id: 'lessons', route: '/s/lessons', target: 'tab-lessons' },
    { id: 'progress', route: '/s/progress', target: 'tab-progress' },
    { id: 'theory', route: '/s/theory', target: 'tab-theory' },
    { id: 'account', route: '/s/me', target: 'tab-account' },
    { id: 'done', route: '/s', target: null },
  ],
}

export const tour = reactive({ active: false, role: 'instructor' as TourRole, step: 0, origin: '' })

/** Seen = the profile carries tour_seen_at. Unknown (no profile yet) counts as seen: never start blind. */
export function tourSeen(profile: { tour_seen_at?: string | null } | null | undefined): boolean {
  return !profile || !!profile.tour_seen_at
}

/** Records it on the profile (so it holds on every device); `profile` is updated in place at once. */
export async function markTourSeen(profile: { id: string; tour_seen_at?: string | null } | null | undefined): Promise<void> {
  if (!profile || profile.tour_seen_at) return
  const at = new Date().toISOString()
  profile.tour_seen_at = at
  const { supabase } = await import('@/lib/supabase')
  await supabase.from('profiles').update({ tour_seen_at: at }).eq('id', profile.id)
}

/** Starts the tour; `origin` is where the person returns when it ends (the screen they started from). */
export function startTour(role: TourRole, origin = ''): void {
  Object.assign(tour, { active: true, role, step: 0, origin })
}

export function endTour(): void {
  tour.active = false
}

/**
 * Whether the tour may start by itself. Never under automation (Playwright sets navigator.webdriver),
 * so tests and the screenshot scripts see the screens as they are; they start it explicitly.
 */
export function mayAutoStart(profile: { tour_seen_at?: string | null } | null | undefined): boolean {
  if (typeof navigator !== 'undefined' && navigator.webdriver) return false
  return !tourSeen(profile)
}
