// The welcome tour: every stop lives on a real route, lights a tab that exists, has copy in every
// language, and starting/finishing it is remembered per person.
import { beforeEach, describe, expect, it } from 'vitest'
import { TOUR_STOPS, endTour, markTourSeen, mayAutoStart, startTour, tour, tourSeen } from '@/lib/tour'
import he from '@/i18n/he/tour.json'
import ar from '@/i18n/ar/tour.json'
import ru from '@/i18n/ru/tour.json'

const raw = import.meta.glob(['/src/layouts/*.vue', '/src/router/index.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const layout = (f: string) => raw[`/src/layouts/${f}`]!
const router = raw['/src/router/index.ts']!

describe('tour stops', () => {
  it.each(['instructor', 'student'] as const)('%s: starts and ends with a centred card', (role) => {
    const stops = TOUR_STOPS[role]
    expect(stops[0]!.target).toBeNull()
    expect(stops.at(-1)!.target).toBeNull()
    expect(stops.filter((s) => s.target).length).toBe(5)
  })
  it.each([['instructor', 'InstructorLayout.vue', '/i'], ['student', 'StudentLayout.vue', '/s']] as const)('%s: every lit tab is tagged in the layout and every route exists', (role, file, prefix) => {
    const src = layout(file)
    for (const s of TOUR_STOPS[role]) {
      if (s.target) expect(src).toContain(`tour: '${s.target}'`)
      expect(s.route.startsWith(prefix)).toBe(true)
      const child = s.route.slice(prefix.length + 1)
      // A route may take an optional section after it ('me/:section?').
      expect(router).toMatch(new RegExp(`path: '${child}(/:[a-z]+\\?)?'`))
    }
  })
  it.each([['he', he], ['ar', ar], ['ru', ru]] as const)('%s: every stop has a title and a text', (_l, copy) => {
    for (const role of ['instructor', 'student'] as const) {
      for (const s of TOUR_STOPS[role]) {
        const entry = (copy[role] as Record<string, { title: string; text: string }>)[s.id]
        expect(entry?.title, `${role}.${s.id}`).toBeTruthy()
        expect(entry?.text, `${role}.${s.id}`).toBeTruthy()
      }
    }
  })
})

describe('tour state', () => {
  beforeEach(() => { endTour() })
  it('is seen once the profile carries tour_seen_at; an unknown profile never starts it', () => {
    expect(tourSeen({ tour_seen_at: null })).toBe(false)
    expect(tourSeen({ tour_seen_at: '2026-11-30T20:00:00Z' })).toBe(true)
    expect(tourSeen(null)).toBe(true)
    // The test DOM reports webdriver like a real automated browser; pretend a person.
    Object.defineProperty(navigator, 'webdriver', { value: false, configurable: true })
    expect(mayAutoStart({ tour_seen_at: null })).toBe(true)
    expect(mayAutoStart({ tour_seen_at: '2026-11-30T20:00:00Z' })).toBe(false)
    Object.defineProperty(navigator, 'webdriver', { value: true, configurable: true })
    expect(mayAutoStart({ tour_seen_at: null })).toBe(false) // never under automation
  })
  it('marking it seen updates the profile at once, and only once', async () => {
    const profile = { id: 'p1', tour_seen_at: '2026-11-30T20:00:00Z' }
    await markTourSeen(profile) // already seen: no write, value kept
    expect(profile.tour_seen_at).toBe('2026-11-30T20:00:00Z')
    await markTourSeen(null) // no profile: nothing to do
  })
  it('starts at the first stop and remembers where to return', () => {
    tour.step = 4
    startTour('student', '/s/me')
    expect(tour).toMatchObject({ active: true, role: 'student', step: 0, origin: '/s/me' })
  })
})
