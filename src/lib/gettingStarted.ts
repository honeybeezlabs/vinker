// The new instructor's first steps, derived from what is really in the account.
// Pure: the numbers come from src/lib/startData.ts; this decides what is done, what is next,
// and how the card shows itself. Sample (is_demo) rows never count as a step done:
// they are counted apart, so trying the app with sample students does not tick the list.

export const STEP_KEYS = ['hours', 'vehicle', 'student', 'invite', 'lesson', 'page', 'docs'] as const
export type StepKey = (typeof STEP_KEYS)[number]

export interface StartFacts {
  /** Weekdays with working hours. */
  hours: number
  /** My own vehicles, sample ones left out. */
  vehicles: number
  /** Real students (not sample). */
  students: number
  /** Real students who signed up through their link. */
  joined: number
  /** General invitation links I made (a student's own link is made with the student, so it proves nothing). */
  generalInvites: number
  /** Accepted invitations of any kind. */
  acceptedInvites: number
  /** The invite sheet was opened from the first-steps card on this device. */
  invitedHere: boolean
  /** Lessons booked with a real student, any status. */
  lessons: number
  /** An enabled public join page. */
  page: boolean
  /** My documents key is published. */
  docKey: boolean
  /** Sample students in the account. */
  demo: number
}

export const EMPTY_FACTS: StartFacts = {
  hours: 0, vehicles: 0, students: 0, joined: 0, generalInvites: 0, acceptedInvites: 0,
  invitedHere: false, lessons: 0, page: false, docKey: false, demo: 0,
}

export interface Step { key: StepKey; done: boolean }

export function deriveSteps(f: StartFacts): Step[] {
  const done: Record<StepKey, boolean> = {
    hours: f.hours > 0,
    vehicle: f.vehicles > 0,
    student: f.students > 0,
    invite: f.joined > 0 || f.acceptedInvites > 0 || f.generalInvites > 0 || f.invitedHere,
    lesson: f.lessons > 0,
    page: f.page,
    docs: f.docKey,
  }
  return STEP_KEYS.map((key) => ({ key, done: done[key] }))
}

export interface StartSummary {
  done: number
  total: number
  /** The first step not done yet, in order; null when all are done. */
  next: StepKey | null
  complete: boolean
}

export function summarize(steps: Step[]): StartSummary {
  const done = steps.filter((s) => s.done).length
  return { done, total: steps.length, next: steps.find((s) => !s.done)?.key ?? null, complete: done === steps.length }
}

/**
 * Where a tap on a step really goes. A lesson needs a student first: with nobody on the roster,
 * "book the first lesson" opens "add a student" instead of an empty lesson form.
 */
export function actionFor(key: StepKey, f: StartFacts): StepKey {
  if (key === 'lesson' && f.students === 0) return 'student'
  return key
}

/** Offer "try it with sample students" only to an account with no students of any kind. */
export const offerDemo = (f: StartFacts) => f.students === 0 && f.demo === 0

export type CardMode = 'hidden' | 'chip' | 'full'
/** Full card while anything is left; a small "all set" chip once all is done; nothing once dismissed. */
export function cardMode(s: StartSummary, dismissed: boolean): CardMode {
  if (dismissed) return 'hidden'
  return s.complete ? 'chip' : 'full'
}

// Per account and device: one phone may sign in as two instructors.
export const dismissKey = (userId: string) => `hege:start:dismissed:${userId}`
export const invitedKey = (userId: string) => `hege:start:invited:${userId}`
