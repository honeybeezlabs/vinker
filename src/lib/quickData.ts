// Data for one-tap messages and lesson reminders. Same conventions as api.ts.
//
// Acting: a school owner may run an employee's diary (supabase.ts sends x-acting-instructor), so
// nothing here takes auth.uid() as the instructor. A message names only the student; the database
// sets the thread's instructor from the student and the sender from the signed-in user.
import { supabase, getActingInstructor, type Student } from './supabase'
import { maybe, ok, unwrap } from './api'
import { pickLanguage, type QuickLang, type QuickLesson } from './quickMessages'
import { MAX_MESSAGE, type Message } from './messages'

export type QuickRecipient = Pick<Student, 'id' | 'full_name' | 'phone' | 'profile_id' | 'spoken_language' | 'instructor_id' | 'pickup_location'> & {
  /** The student's app language (profiles.locale), when they have joined. */
  locale: string | null
}
export type QuickLessonRow = {
  id: string
  starts_at: string
  ends_at: string
  kind: string
  status: string
  pickup_location: string | null
  summary: string | null
  reminder_sent_at: string | null
  vehicle: { name: string } | null
}

const RECIPIENT_COLS = 'id, full_name, phone, profile_id, spoken_language, instructor_id, pickup_location'
const LESSON_COLS = 'id, starts_at, ends_at, kind, status, pickup_location, summary, reminder_sent_at, vehicle:vehicles(name)'

/** The instructor whose rows are being worked on: the employee while acting, else me. */
export const workingInstructorId = (userId: string | null) => getActingInstructor() ?? userId

export const recipientLanguage = (r: Pick<QuickRecipient, 'locale' | 'spoken_language'>): QuickLang =>
  pickLanguage({ appLocale: r.locale, spokenLanguage: r.spoken_language })

/** Students with what a message needs: joined or not, phone, languages. */
export async function loadRecipients(studentIds: string[]): Promise<Map<string, QuickRecipient>> {
  const out = new Map<string, QuickRecipient>()
  const ids = [...new Set(studentIds)]
  if (!ids.length) return out
  const rows = unwrap(await supabase.from('students').select(RECIPIENT_COLS).in('id', ids))
  const profileIds = rows.map((r) => r.profile_id).filter((x): x is string => !!x)
  const locales = new Map<string, string>()
  if (profileIds.length) {
    const profiles = maybe(await supabase.from('profiles').select('id, locale').in('id', profileIds)) ?? []
    for (const p of profiles) if (p.locale) locales.set(p.id, p.locale)
  }
  for (const r of rows) out.set(r.id, { ...r, locale: r.profile_id ? locales.get(r.profile_id) ?? null : null })
  return out
}

export interface QuickData {
  recipient: QuickRecipient
  instructorName: string | null
  /** What the student owes, 0 when even or in credit. */
  debt: number
  nextLesson: QuickLessonRow | null
  lastSummary: QuickLessonRow | null
}

/** Everything the message sheet needs for one student, in one round. */
export async function loadQuickData(studentId: string): Promise<QuickData> {
  const nowIso = new Date().toISOString()
  const [recipients, balances, next, last] = await Promise.all([
    loadRecipients([studentId]),
    supabase.rpc('accounts'),
    supabase.from('lessons').select(LESSON_COLS).eq('student_id', studentId).eq('status', 'scheduled').gte('starts_at', nowIso).order('starts_at').limit(1).maybeSingle(),
    supabase.from('lessons').select(LESSON_COLS).eq('student_id', studentId).eq('status', 'scheduled').not('summary', 'is', null).neq('summary', '').lte('starts_at', nowIso).order('starts_at', { ascending: false }).limit(1).maybeSingle(),
  ])
  const recipient = recipients.get(studentId)
  if (!recipient) throw new Error('hege:not_found')
  const row = (maybe(balances) ?? []).find((b) => b.student_id === studentId)
  const instructor = maybe(await supabase.from('profiles').select('full_name').eq('id', recipient.instructor_id).maybeSingle())
  return {
    recipient,
    instructorName: instructor?.full_name?.trim() || null,
    debt: row && Number(row.balance) < 0 ? -Number(row.balance) : 0,
    nextLesson: maybe(next) as QuickLessonRow | null,
    lastSummary: maybe(last) as QuickLessonRow | null,
  }
}

/** A lesson row as the templates read it; the student's usual pickup point when the lesson has none. */
export function toQuickLesson(l: Pick<QuickLessonRow, 'starts_at' | 'kind' | 'pickup_location'> & { vehicle?: { name: string } | null }, fallbackPickup?: string | null): QuickLesson {
  return { startsAt: l.starts_at, kind: l.kind, pickup: l.pickup_location || fallbackPickup || null, vehicle: l.vehicle?.name ?? null }
}

/** Into the student's thread in the app (and from there to their bell, push and SMS). */
export async function sendInApp(r: Pick<QuickRecipient, 'id' | 'instructor_id'>, body: string): Promise<Message> {
  const text = body.trim().slice(0, MAX_MESSAGE)
  // instructor_id is required by the type; the database overwrites it with the student's instructor.
  return unwrap(await supabase.from('messages').insert({ student_id: r.id, instructor_id: r.instructor_id, body: text }).select().single())
}

/** A reminder went out by hand: the automatic one is skipped for this lesson. */
export async function markReminderSent(lessonId: string): Promise<void> {
  ok(await supabase.rpc('mark_reminder_sent', { p_lesson_id: lessonId }))
}

/** When each lesson was reminded (by hand or by the automatic job), fresh from the server. */
export async function reminderTimes(lessonIds: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>()
  if (!lessonIds.length) return out
  const rows = unwrap(await supabase.from('lessons').select('id, reminder_sent_at').in('id', lessonIds))
  for (const r of rows) out.set(r.id, r.reminder_sent_at)
  return out
}

// ---- automatic reminders ----------------------------------------------------------------------

export const AUTO_REMINDER_HOURS = [1, 2, 3, 6, 12, 24, 48] as const
export const QUICK_HOURS = [2, 12, 24, 48] as const

export async function autoReminderHours(instructorId: string): Promise<number | null> {
  const row = maybe(await supabase.from('instructors').select('auto_reminder_hours').eq('id', instructorId).maybeSingle())
  return row?.auto_reminder_hours ?? null
}
export async function setAutoReminderHours(instructorId: string, hours: number | null): Promise<void> {
  unwrap(await supabase.from('instructors').update({ auto_reminder_hours: hours }).eq('id', instructorId).select('id').single())
}
