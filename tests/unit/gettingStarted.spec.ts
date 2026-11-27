import { describe, expect, it } from 'vitest'
import { EMPTY_FACTS, STEP_KEYS, actionFor, cardMode, deriveSteps, dismissKey, invitedKey, offerDemo, summarize, type StartFacts } from '@/lib/gettingStarted'

const facts = (patch: Partial<StartFacts> = {}): StartFacts => ({ ...EMPTY_FACTS, ...patch })
const doneKeys = (f: StartFacts) => deriveSteps(f).filter((s) => s.done).map((s) => s.key)

describe('getting started: steps', () => {
  it('an empty account has every step open, in order, and the first one next', () => {
    const steps = deriveSteps(facts())
    expect(steps.map((s) => s.key)).toEqual([...STEP_KEYS])
    expect(steps.every((s) => !s.done)).toBe(true)
    expect(summarize(steps)).toEqual({ done: 0, total: 7, next: 'hours', complete: false })
  })

  it('right after onboarding: hours and the first vehicle are done, a student is next', () => {
    const s = summarize(deriveSteps(facts({ hours: 5, vehicles: 1 })))
    expect(s.done).toBe(2)
    expect(s.next).toBe('student')
  })

  it('a student added does not count as an invite sent (its link is made automatically)', () => {
    expect(doneKeys(facts({ students: 1 }))).toEqual(['student'])
  })

  it('an invite counts once a student joined, a link was accepted, a general link exists, or it was opened here', () => {
    for (const patch of [{ joined: 1 }, { acceptedInvites: 1 }, { generalInvites: 1 }, { invitedHere: true }]) {
      expect(doneKeys(facts(patch))).toContain('invite')
    }
  })

  it('the page and the documents key come from their rows', () => {
    expect(doneKeys(facts({ page: true, docKey: true }))).toEqual(['page', 'docs'])
  })

  it('sample students tick nothing', () => {
    expect(doneKeys(facts({ demo: 4 }))).toEqual([])
  })

  it('all done is complete with no next step', () => {
    const s = summarize(deriveSteps(facts({ hours: 6, vehicles: 2, students: 3, joined: 1, lessons: 4, page: true, docKey: true })))
    expect(s).toEqual({ done: 7, total: 7, next: null, complete: true })
  })
})

describe('getting started: actions and display', () => {
  it('booking a lesson with nobody on the roster goes to adding a student', () => {
    expect(actionFor('lesson', facts())).toBe('student')
    expect(actionFor('lesson', facts({ students: 1 }))).toBe('lesson')
    expect(actionFor('page', facts())).toBe('page')
  })

  it('offers sample students only to an account with no students of any kind', () => {
    expect(offerDemo(facts())).toBe(true)
    expect(offerDemo(facts({ students: 1 }))).toBe(false)
    expect(offerDemo(facts({ demo: 4 }))).toBe(false)
  })

  it('full card while open, a chip when complete, nothing once dismissed', () => {
    const open = summarize(deriveSteps(facts()))
    const complete = summarize(deriveSteps(facts({ hours: 1, vehicles: 1, students: 1, joined: 1, lessons: 1, page: true, docKey: true })))
    expect(cardMode(open, false)).toBe('full')
    expect(cardMode(complete, false)).toBe('chip')
    expect(cardMode(open, true)).toBe('hidden')
    expect(cardMode(complete, true)).toBe('hidden')
  })

  it('remembers per account', () => {
    expect(dismissKey('a')).not.toBe(dismissKey('b'))
    expect(invitedKey('a')).not.toBe(dismissKey('a'))
  })
})
