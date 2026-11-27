// Pilot operations: feedback, terms consent, the deletion request and the data export.
// The export runs in the browser over RLS: it holds exactly what this person can read, nothing more.
import { supabase } from './supabase'
import { maybe, ok } from './api'
import type { Database } from './database.types'

// ---- feedback ---------------------------------------------------------------

export interface FeedbackInput {
  message: string
  mood: number | null
  screen: string | null
  locale: string
  appVersion: string
  role: string | null
}

export async function sendFeedback(profileId: string, f: FeedbackInput) {
  ok(await supabase.from('feedback').insert({
    profile_id: profileId,
    message: f.message.trim().slice(0, 4000),
    mood: f.mood,
    screen: f.screen ? f.screen.slice(0, 200) : null,
    locale: f.locale,
    app_version: f.appVersion.slice(0, 40),
    role: f.role,
    user_agent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 400) : null,
  }))
}

// ---- terms ------------------------------------------------------------------

export async function acceptTerms(version: string) {
  ok(await supabase.rpc('accept_terms', { p_version: version }))
}

// ---- deletion request -------------------------------------------------------

export type DeletionRequest = Database['public']['Tables']['deletion_requests']['Row']

export async function myDeletionRequest(profileId: string): Promise<DeletionRequest | null> {
  return maybe(await supabase.from('deletion_requests').select('*').eq('profile_id', profileId).maybeSingle())
}
export async function requestDeletion(profileId: string, reason: string | null) {
  const r = reason?.trim().slice(0, 1000) || null
  ok(await supabase.from('deletion_requests').insert({ profile_id: profileId, reason: r }))
}
export async function cancelDeletion(profileId: string) {
  ok(await supabase.from('deletion_requests').delete().eq('profile_id', profileId))
}

// ---- export -----------------------------------------------------------------

type TableName = keyof Database['public']['Tables']
type Result = { data: unknown[] | null; error: { message: string } | null }
// The typed client cannot express "any table" generically; this is the small surface used below.
interface LooseQuery extends PromiseLike<Result> {
  eq(column: string, value: string): LooseQuery
  in(column: string, values: string[]): LooseQuery
  order(column: string, o?: { ascending: boolean }): LooseQuery
  range(from: number, to: number): LooseQuery
}
const from = (table: TableName, columns = '*') =>
  (supabase.from(table) as unknown as { select(c: string): LooseQuery }).select(columns)

const PAGE = 1000

/** Every row of a table this person can read (optionally filtered), page by page. */
async function readAll(table: TableName, o: { columns?: string; eq?: [string, string]; in?: [string, string[]]; order: string }): Promise<unknown[]> {
  if (o.in && o.in[1].length === 0) return []
  const rows: unknown[] = []
  for (let start = 0; ; start += PAGE) {
    let q = from(table, o.columns)
    if (o.eq) q = q.eq(o.eq[0], o.eq[1])
    if (o.in) q = q.in(o.in[0], o.in[1])
    const { data, error } = await q.order(o.order, { ascending: true }).range(start, start + PAGE - 1)
    if (error) throw new Error(error.message)
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE) return rows
  }
}

// A document's list entry; the file itself and its key material are left out.
const DOCUMENT_COLUMNS = 'id, instructor_id, student_id, kind, title, mime, size, uploaded_by, created_at'

/** Everything this person can read, as one JSON-ready object. */
export async function collectMyData(profileId: string, role: 'instructor' | 'student' | null): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {
    app: 'Winker',
    exported_at: new Date().toISOString(),
    role,
    profile: await readAll('profiles', { eq: ['id', profileId], order: 'id' }).then((r) => r[0] ?? null),
  }
  const mine = (table: TableName, order = 'created_at', columns?: string) =>
    readAll(table, { eq: ['instructor_id', profileId], order, columns })

  if (role === 'instructor') {
    const [rules, availability, blocked, students, licensing, licences, skills, studentSkills, lessons, money, vehicles, vehicleLogs, notes, documents, signRequests, messages, page, joinRequests] = await Promise.all([
      readAll('instructors', { eq: ['id', profileId], order: 'id' }).then((r) => r[0] ?? null),
      mine('instructor_availability', 'weekday'),
      mine('blocked_times', 'starts_at'),
      mine('students'),
      readAll('student_licensing', { order: 'student_id' }),
      readAll('student_licences', { order: 'created_at' }),
      mine('skills'),
      readAll('student_skills', { order: 'updated_at' }),
      mine('lessons', 'starts_at'),
      mine('transactions', 'occurred_on'),
      mine('vehicles'),
      mine('vehicle_logs', 'occurred_on'),
      mine('notes'),
      mine('documents', 'created_at', DOCUMENT_COLUMNS),
      mine('sign_requests'),
      mine('messages'),
      mine('instructor_pages').then((r) => r[0] ?? null),
      mine('join_requests'),
    ])
    Object.assign(out, {
      rules: { ...(rules as object | null), availability, blocked_times: blocked, skills },
      students: { list: students, licensing, licences_held: licences, skill_levels: studentSkills },
      lessons, money, vehicles: { list: vehicles, logs: vehicleLogs }, notes, documents,
      signature_requests: signRequests, messages, public_page: page, join_requests: joinRequests,
    })
  } else if (role === 'student') {
    const records = await readAll('students', { eq: ['profile_id', profileId], order: 'created_at' })
    const ids = records.map((r) => (r as { id: string }).id)
    const byStudent = (table: TableName, order = 'created_at', columns?: string) => readAll(table, { in: ['student_id', ids], order, columns })
    const [lessons, money, messages, theory, signed, documents, licensing, licences, skills] = await Promise.all([
      byStudent('lessons', 'starts_at'),
      byStudent('transactions', 'occurred_on'),
      byStudent('messages'),
      byStudent('theory_attempts'),
      byStudent('sign_requests'),
      byStudent('documents', 'created_at', DOCUMENT_COLUMNS),
      byStudent('student_licensing', 'student_id'),
      byStudent('student_licences'),
      byStudent('student_skills', 'updated_at'),
    ])
    Object.assign(out, {
      student_record: records, lessons, money, messages, theory_rounds: theory,
      signed_documents: signed, documents, licensing, licences_held: licences, skill_levels: skills,
    })
  }
  out.feedback = await readAll('feedback', { eq: ['profile_id', profileId], order: 'created_at' })
  out.deletion_request = await readAll('deletion_requests', { eq: ['profile_id', profileId], order: 'requested_at' }).then((r) => r[0] ?? null)
  return out
}

/** Save the export as a JSON file on this device. */
export function downloadJson(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
