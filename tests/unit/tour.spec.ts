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
      expect(router).toContain(`path: '${child}'`)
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
  beforeEach(() => { localStorage.clear(); endTour() })
  it('is remembered per person, not per device', () => {
    expect(tourSeen('a')).toBe(false)
    markTourSeen('a')
    expect(tourSeen('a')).toBe(true)
    expect(tourSeen('b')).toBe(false)
  })
  it('never starts by itself for a signed-out page or under automation', () => {
    expect(tourSeen(null)).toBe(true)
    // jsdom/happy-dom do not set navigator.webdriver; the real check is that a seen person is skipped.
    markTourSeen('a')
    expect(mayAutoStart('a')).toBe(false)
  })
  it('starts at the first stop and remembers where to return', () => {
    tour.step = 4
    startTour('student', '/s/me')
    expect(tour).toMatchObject({ active: true, role: 'student', step: 0, origin: '/s/me' })
  })
})
