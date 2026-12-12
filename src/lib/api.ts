// Every Supabase call the screens make. Reads go through RLS; writes to
// lessons go through the RPCs so the rules in Postgres always apply.
import { supabase, type Lesson, type Student, type BlockedTime, type Invitation, type Availability, type Vehicle, type VehicleLog, type Note, type Skill, type Transaction, type Licensing, type AppNotification } from './supabase'
import type { LessonKind, RequirementKey } from './domain'
import { addDaysKey, israelDateTime } from './time'

export type LessonWithStudent = Lesson & {
  student: Pick<Student, 'id' | 'full_name' | 'phone'> | null
  vehicle: Pick<Vehicle, 'id' | 'name'> | null
}
const LESSON_JOIN = '*, student:students(id, full_name, phone), vehicle:vehicles(id, name)'

// Supabase responses are a union of {data, error: null} | {data: null, error};
// `unwrap` is for queries that must return rows, `maybe` for maybeSingle().
export const unwrap = <T>(r: { data: T; error: { message: string } | null }): NonNullable<T> => {
  if (r.error) throw new Error(r.error.message)
  if (r.data == null) throw new Error('hege:not_found')
  return r.data as NonNullable<T>
}
export const maybe = <T>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message)
  return r.data
}
/** For writes that return no rows (a plain delete): only the error matters. */
export const ok = (r: { error: { message: string } | null }) => {
  if (r.error) throw new Error(r.error.message)
}

// ---- lessons -------------------------------------------------------------

export async function lessonsBetween(fromKey: string, toKeyExclusive: string): Promise<LessonWithStudent[]> {
  const from = israelDateTime(fromKey, '00:00').toISOString()
  const to = israelDateTime(toKeyExclusive, '00:00').toISOString()
  return unwrap(
    await supabase
      .from('lessons')
      .select(LESSON_JOIN)
      .gte('starts_at', from)
      .lt('starts_at', to)
      .order('starts_at'),
  )
}

export async function upcomingLessons(limit = 50): Promise<LessonWithStudent[]> {
  return unwrap(
    await supabase
      .from('lessons')
      .select(LESSON_JOIN)
      .eq('status', 'scheduled')
      .gte('ends_at', new Date().toISOString())
      .order('starts_at')
      .limit(limit),
  )
}

export async function pastLessons(limit = 50): Promise<LessonWithStudent[]> {
  return unwrap(
    await supabase
      .from('lessons')
      .select(LESSON_JOIN)
      .lt('ends_at', new Date().toISOString())
      .order('starts_at', { ascending: false })
      .limit(limit),
  )
}

/** Lessons that happened: scheduled and already over. */
export async function completedCount(): Promise<number> {
  const rows = unwrap(await supabase.from('lessons').select('units').eq('status', 'scheduled').neq('kind', 'test').lt('ends_at', new Date().toISOString()))
  return rows.reduce((n, r) => n + r.units, 0)
}

export async function lessonsForStudent(studentId: string): Promise<LessonWithStudent[]> {
  return unwrap(await supabase.from('lessons').select(LESSON_JOIN).eq('student_id', studentId).order('starts_at', { ascending: false }))
}

export async function availableSlots(dateKey: string, instructorId?: string, minutes?: number) {
  return unwrap(await supabase.rpc('available_slots', { p_date: dateKey, p_instructor: instructorId, p_minutes: minutes }))
}

export async function availableDays(fromKey: string, toKey: string, instructorId?: string, minutes?: number) {
  return unwrap(await supabase.rpc('available_days', { p_from: fromKey, p_to: toKey, p_instructor: instructorId, p_minutes: minutes }))
}

export async function updateMyDetails(fullName: string, phone: string | null, pickup?: string) {
  return unwrap(await supabase.rpc('update_my_details', { p_full_name: fullName, p_phone: phone ?? '', p_pickup: pickup }))
}

export interface BookOptions { studentId?: string; note?: string; kind?: LessonKind; vehicleId?: string | null; minutes?: number; pickup?: string }
export async function bookLesson(startsAt: Date, o: BookOptions = {}): Promise<Lesson> {
  return unwrap(await supabase.rpc('book_lesson', {
    p_starts_at: startsAt.toISOString(), p_student_id: o.studentId, p_note: o.note || undefined, p_kind: o.kind ?? 'lesson',
    p_vehicle_id: o.vehicleId ?? undefined, p_minutes: o.minutes, p_pickup: o.pickup || undefined,
  }))
}

/** A weekly series for `weeks` weeks; one result line per week. */
export async function bookSeries(startsAt: Date, studentId: string, weeks: number, o: { note?: string; kind?: LessonKind; vehicleId?: string | null } = {}) {
  return unwrap(await supabase.rpc('book_series', {
    p_starts_at: startsAt.toISOString(), p_student_id: studentId, p_weeks: weeks, p_note: o.note || undefined, p_kind: o.kind ?? 'lesson', p_vehicle_id: o.vehicleId ?? undefined,
  }))
}

export type LessonPatch = Partial<{ status: 'scheduled' | 'no_show'; vehicle_id: string | null; note: string; pickup_location: string; price: number; summary: string; result: 'pass' | 'fail' | null }>
export async function editLesson(lessonId: string, patch: LessonPatch): Promise<Lesson> {
  return unwrap(await supabase.rpc('edit_lesson', { p_lesson_id: lessonId, p_patch: patch }))
}

export async function rateLesson(lessonId: string, rating: number): Promise<Lesson> {
  return unwrap(await supabase.rpc('rate_lesson', { p_lesson_id: lessonId, p_rating: rating }))
}

export async function rescheduleLesson(lessonId: string, startsAt: Date): Promise<Lesson> {
  return unwrap(await supabase.rpc('reschedule_lesson', { p_lesson_id: lessonId, p_starts_at: startsAt.toISOString() }))
}

export async function cancelLesson(lessonId: string): Promise<Lesson> {
  return unwrap(await supabase.rpc('cancel_lesson', { p_lesson_id: lessonId }))
}

/** Re-run `fn` whenever the caller's lessons change. Returns an unsubscribe. */
export function onLessonsChange(fn: () => void): () => void {
  const channel = supabase
    .channel('lessons-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'lessons' }, () => fn())
    .subscribe()
  return () => { void supabase.removeChannel(channel) }
}

// ---- students ------------------------------------------------------------

export async function listStudents(): Promise<Student[]> {
  return unwrap(await supabase.from('students').select('*').order('full_name'))
}

export async function getStudent(id: string): Promise<Student | null> {
  return maybe(await supabase.from('students').select('*').eq('id', id).maybeSingle())
}

export type StudentInput = Partial<Pick<Student, 'full_name' | 'phone' | 'email' | 'id_number' | 'birth_date' | 'address' | 'pickup_location' | 'licence_category' | 'transmission' | 'status' | 'default_vehicle_id' | 'lesson_price' | 'target_lessons' | 'can_book' | 'spoken_language' | 'restrictions' | 'restrictions_note' | 'photo_path'>>
export async function createStudent(input: StudentInput & { full_name: string }, instructorId: string): Promise<{ student: Student; invitation: Invitation }> {
  const student = unwrap(await supabase.from('students').insert({ ...input, instructor_id: instructorId }).select().single())
  const invitation = unwrap(await supabase.from('invitations').insert({ instructor_id: instructorId, student_id: student.id }).select().single())
  return { student, invitation }
}

export async function updateStudent(id: string, patch: StudentInput): Promise<Student> {
  return unwrap(await supabase.from('students').update(patch).eq('id', id).select().single())
}

export async function deleteStudent(id: string) {
  ok(await supabase.from('students').delete().eq('id', id))
}

// ---- notes (instructor only) ---------------------------------------------

export async function listNotes(studentId: string): Promise<Note[]> {
  return unwrap(await supabase.from('notes').select('*').eq('student_id', studentId).order('pinned', { ascending: false }).order('created_at', { ascending: false }))
}
export async function addNote(instructorId: string, studentId: string, body: string, lessonId?: string): Promise<Note> {
  return unwrap(await supabase.from('notes').insert({ instructor_id: instructorId, student_id: studentId, body, lesson_id: lessonId }).select().single())
}
export async function updateNote(id: string, patch: Partial<Pick<Note, 'body' | 'pinned'>>): Promise<Note> {
  return unwrap(await supabase.from('notes').update(patch).eq('id', id).select().single())
}
export async function deleteNote(id: string) {
  ok(await supabase.from('notes').delete().eq('id', id))
}

// ---- invitations ---------------------------------------------------------

export async function activeInvitation(studentId: string | null, instructorId: string): Promise<Invitation | null> {
  let q = supabase.from('invitations').select('*').eq('instructor_id', instructorId).is('accepted_at', null).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1)
  q = studentId ? q.eq('student_id', studentId) : q.is('student_id', null)
  const rows = unwrap(await q)
  return rows[0] ?? null
}

export async function createInvitation(instructorId: string, studentId: string | null): Promise<Invitation> {
  return unwrap(await supabase.from('invitations').insert({ instructor_id: instructorId, student_id: studentId }).select().single())
}

export const inviteUrl = (token: string) => `${window.location.origin}/join/${token}`

export async function invitationPreview(token: string) {
  const rows = unwrap(await supabase.rpc('invitation_preview', { p_token: token }))
  return rows[0] ?? null
}

export async function acceptInvitation(token: string): Promise<Student> {
  return unwrap(await supabase.rpc('accept_invitation', { p_token: token }))
}

// ---- availability & blocks ----------------------------------------------

export async function listAvailability(instructorId: string): Promise<Availability[]> {
  return unwrap(await supabase.from('instructor_availability').select('*').eq('instructor_id', instructorId).order('weekday'))
}

export async function setAvailability(days: Array<{ weekday: number; start: string; end: string }>) {
  return unwrap(await supabase.rpc('set_availability', { p_days: days }))
}

export async function updateInstructorRules(id: string, patch: { lesson_minutes?: number; buffer_minutes?: number; min_notice_hours?: number; max_days_ahead?: number; cancel_notice_hours?: number; target_lessons?: number; lesson_price?: number; test_price?: number; max_per_day?: number | null; max_per_week?: number | null; allow_double?: boolean; business_name?: string | null }) {
  return unwrap(await supabase.from('instructors').update(patch).eq('id', id).select().single())
}

// ---- business number (ח.פ / עוסק מורשה): its own table, the instructor's eyes only -------------

export async function getMyBusiness(uid: string): Promise<{ business_id: string; verified_at: string | null } | null> {
  return maybe(await supabase.from('instructor_business').select('business_id, verified_at').eq('instructor_id', uid).maybeSingle())
}

/** Saves, changes or (with null) removes the number. The database refuses a wrong check digit. */
export async function saveMyBusiness(uid: string, businessId: string | null): Promise<void> {
  if (!businessId) { unwrap(await supabase.from('instructor_business').delete().eq('instructor_id', uid).select()); return }
  const existing = await getMyBusiness(uid)
  if (existing?.business_id === businessId) return
  if (existing) unwrap(await supabase.from('instructor_business').update({ business_id: businessId }).eq('instructor_id', uid).select())
  else unwrap(await supabase.from('instructor_business').insert({ instructor_id: uid, business_id: businessId }).select())
}

export async function updateProfile(id: string, patch: { full_name?: string; phone?: string | null }) {
  return unwrap(await supabase.from('profiles').update(patch).eq('id', id).select().single())
}

export async function listBlockedTimes(instructorId: string, fromKey: string, toKeyExclusive: string): Promise<BlockedTime[]> {
  return unwrap(
    await supabase.from('blocked_times').select('*').eq('instructor_id', instructorId)
      .lt('starts_at', israelDateTime(toKeyExclusive, '00:00').toISOString())
      .gt('ends_at', israelDateTime(fromKey, '00:00').toISOString())
      .order('starts_at'),
  )
}

export async function upcomingBlockedTimes(instructorId: string): Promise<BlockedTime[]> {
  return unwrap(await supabase.from('blocked_times').select('*').eq('instructor_id', instructorId).gt('ends_at', new Date().toISOString()).order('starts_at'))
}

export async function addBlockedTime(instructorId: string, startsAt: Date, endsAt: Date, reason: string | null): Promise<BlockedTime> {
  return unwrap(await supabase.from('blocked_times').insert({ instructor_id: instructorId, starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), reason }).select().single())
}

export async function removeBlockedTime(id: string) {
  ok(await supabase.from('blocked_times').delete().eq('id', id))
}

export async function instructorRules(instructorId: string) {
  return unwrap(await supabase.from('instructors').select('*').eq('id', instructorId).single())
}

export async function instructorProfile(instructorId: string) {
  return unwrap(await supabase.from('profiles').select('full_name, phone').eq('id', instructorId).single())
}

export const dayRange = (key: string) => ({ from: key, to: addDaysKey(key, 1) })

// ---- vehicles ------------------------------------------------------------

export async function listVehicles(): Promise<Vehicle[]> {
  return unwrap(await supabase.from('vehicles').select('*').order('active', { ascending: false }).order('created_at'))
}
export async function getVehicle(id: string): Promise<Vehicle | null> {
  return maybe(await supabase.from('vehicles').select('*').eq('id', id).maybeSingle())
}
export type VehicleInput = Partial<Pick<Vehicle, 'name' | 'plate' | 'kind' | 'licence_category' | 'transmission' | 'active' | 'annual_test_until' | 'insurance_until' | 'licence_until' | 'odometer_km' | 'notes'>>
export async function createVehicle(instructorId: string, input: VehicleInput & { name: string }): Promise<Vehicle> {
  return unwrap(await supabase.from('vehicles').insert({ ...input, instructor_id: instructorId }).select().single())
}
export async function updateVehicle(id: string, patch: VehicleInput): Promise<Vehicle> {
  return unwrap(await supabase.from('vehicles').update(patch).eq('id', id).select().single())
}
export async function deleteVehicle(id: string) {
  ok(await supabase.from('vehicles').delete().eq('id', id))
}
export async function listVehicleLogs(vehicleId: string): Promise<VehicleLog[]> {
  return unwrap(await supabase.from('vehicle_logs').select('*').eq('vehicle_id', vehicleId).order('occurred_on', { ascending: false }).order('created_at', { ascending: false }))
}
export async function addVehicleLog(instructorId: string, vehicleId: string, input: Pick<VehicleLog, 'kind'> & Partial<Pick<VehicleLog, 'occurred_on' | 'odometer_km' | 'cost' | 'title'>>): Promise<VehicleLog> {
  return unwrap(await supabase.from('vehicle_logs').insert({ ...input, instructor_id: instructorId, vehicle_id: vehicleId }).select().single())
}
export async function deleteVehicleLog(id: string) {
  ok(await supabase.from('vehicle_logs').delete().eq('id', id))
}
export async function lessonsForVehicle(vehicleId: string, fromKey: string, toKeyExclusive: string): Promise<LessonWithStudent[]> {
  return unwrap(await supabase.from('lessons').select(LESSON_JOIN).eq('vehicle_id', vehicleId).eq('status', 'scheduled')
    .gte('starts_at', israelDateTime(fromKey, '00:00').toISOString()).lt('starts_at', israelDateTime(toKeyExclusive, '00:00').toISOString()).order('starts_at'))
}

// ---- progress, requirements, skills --------------------------------------

export interface StudentOverview {
  student_id: string
  status: string
  licence_category: string
  lessons_done: number
  target: number
  ready: boolean
  next_test_at: string | null
  min_age_test: number | null
  test_age_date: string | null
  lessons_note: string | null
  requirements: Array<{ key: RequirementKey; done: boolean; date: string | null }>
  account: { charged: number; paid: number; balance: number }
  skills: Array<{ id: string; area: string; title: string; level: number }>
  tests: Array<{ id: string; kind: 'test' | 'internal_test'; starts_at: string; result: 'pass' | 'fail' | null; status: string; licence_category: string }>
  /** Vehicle-type track of the class: car, moto, heavy, bus, tractor. */
  track: string
  /** Licences the student already holds. */
  held: Array<{ category: string; obtained_on: string }>
  /** Upgrade rules for this class (from licence_paths). */
  paths: Array<{ held: string; min_lessons: number | null; required: boolean; months: number | null }>
}
export async function studentOverview(studentId?: string): Promise<StudentOverview> {
  return unwrap(await supabase.rpc('student_overview', { p_student_id: studentId })) as unknown as StudentOverview
}
export async function readinessReport() {
  return unwrap(await supabase.rpc('readiness_report'))
}
export async function setLicensing(studentId: string, patch: Partial<Pick<Licensing, 'green_form_at' | 'eye_test_at' | 'theory_passed_at' | 'test_fee_paid_at'>>) {
  return unwrap(await supabase.from('student_licensing').upsert({ student_id: studentId, ...patch, updated_at: new Date().toISOString() }).select().single())
}
export async function getLicensing(studentId: string): Promise<Licensing | null> {
  return maybe(await supabase.from('student_licensing').select('*').eq('student_id', studentId).maybeSingle())
}
export async function setSkillLevel(studentId: string, skillId: string, level: number) {
  unwrap(await supabase.from('student_skills').upsert({ student_id: studentId, skill_id: skillId, level, updated_at: new Date().toISOString() }).select())
}
export async function listSkills(): Promise<Skill[]> {
  return unwrap(await supabase.from('skills').select('*').order('sort'))
}
export async function addSkill(instructorId: string, area: string, title: string, sort: number): Promise<Skill> {
  return unwrap(await supabase.from('skills').insert({ instructor_id: instructorId, area, title, sort }).select().single())
}
export async function deleteSkill(id: string) {
  ok(await supabase.from('skills').delete().eq('id', id))
}
export async function testLessons(): Promise<LessonWithStudent[]> {
  return unwrap(await supabase.from('lessons').select(LESSON_JOIN).in('kind', ['test', 'internal_test']).neq('status', 'cancelled').order('starts_at', { ascending: false }).limit(200))
}

export type LicenceRule = { category: string; description: string | null; min_lessons: number | null; lessons_note: string | null; min_age_theory: number | null; min_age_lessons: number | null; min_age_test: number | null; source_updated: string | null }
/** Official per-licence rules, from the Ministry of Transport's open data. */
export async function licenceRules(): Promise<LicenceRule[]> {
  return unwrap(await supabase.from('licence_rules').select('category, description, min_lessons, lessons_note, min_age_theory, min_age_lessons, min_age_test, source_updated'))
}

// ---- money ---------------------------------------------------------------

export async function accounts() {
  return unwrap(await supabase.rpc('accounts'))
}
export type TransactionWithStudent = Transaction & { student: Pick<Student, 'id' | 'full_name'> | null }
export async function listTransactions(o: { studentId?: string; fromKey?: string; toKeyExclusive?: string; limit?: number } = {}): Promise<TransactionWithStudent[]> {
  let q = supabase.from('transactions').select('*, student:students(id, full_name)').order('occurred_on', { ascending: false }).order('created_at', { ascending: false }).limit(o.limit ?? 200)
  if (o.studentId) q = q.eq('student_id', o.studentId)
  if (o.fromKey) q = q.gte('occurred_on', o.fromKey)
  if (o.toKeyExclusive) q = q.lt('occurred_on', o.toKeyExclusive)
  return unwrap(await q)
}
export async function addTransaction(instructorId: string, input: Pick<Transaction, 'student_id' | 'kind' | 'amount'> & Partial<Pick<Transaction, 'method' | 'title' | 'occurred_on'>>): Promise<Transaction> {
  return unwrap(await supabase.from('transactions').insert({ ...input, instructor_id: instructorId }).select().single())
}
export async function deleteTransaction(id: string) {
  ok(await supabase.from('transactions').delete().eq('id', id))
}

export interface MonthlyReport {
  month: string
  lessons: number; planned: number; no_shows: number; cancelled: number
  charged: number; income: number; discounts: number; vehicle_costs: number
  tests_pass: number; tests_fail: number; tests_planned: number; new_students: number
  by_method: Record<string, number>
  by_day: Array<{ day: string; lessons: number; income: number }>
}
export async function monthlyReport(monthKey: string): Promise<MonthlyReport> {
  return unwrap(await supabase.rpc('monthly_report', { p_month: monthKey })) as unknown as MonthlyReport
}

// ---- notifications -------------------------------------------------------

export async function listNotifications(limit = 50): Promise<AppNotification[]> {
  return unwrap(await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(limit))
}
export async function unreadCount(): Promise<number> {
  const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null)
  if (error) throw new Error(error.message)
  return count ?? 0
}
export async function markAllRead() {
  unwrap(await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null).select('id'))
}
export function onNotifications(fn: () => void): () => void {
  const channel = supabase.channel('notifications-live').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, () => fn()).subscribe()
  return () => { void supabase.removeChannel(channel) }
}

// ---- daily time-savers (2026-12-11) --------------------------------------------------------------

/** Finished lessons not wrapped up yet (last 14 days), the one that just ended first. */
export async function pendingWrapUps(): Promise<LessonWithStudent[]> {
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString()
  return unwrap(
    await supabase.from('lessons').select(LESSON_JOIN)
      .eq('status', 'scheduled').is('wrapped_at', null)
      .lt('ends_at', new Date().toISOString()).gt('ends_at', since)
      .neq('kind', 'test')
      .order('starts_at', { ascending: false }).limit(20),
  ) as LessonWithStudent[]
}

export async function wrapUpLesson(lessonId: string, input: {
  attended: boolean; summary?: string; skills?: Array<{ skill_id: string; level: number }>; payment?: number | null; method?: string | null
}) {
  return unwrap(await supabase.rpc('wrap_up_lesson', {
    p_lesson_id: lessonId, p_attended: input.attended, p_summary: input.summary ?? undefined,
    p_skills: input.skills ?? [], p_payment: input.payment ?? undefined, p_method: input.method ?? undefined,
  }))
}

export async function setWantsEarlier(on: boolean): Promise<boolean> {
  return unwrap(await supabase.rpc('set_wants_earlier', { p_on: on })) as boolean
}

export type EtaStatus = 'on_way' | 'late5' | 'late10' | 'arrived'
export async function lessonEta(lessonId: string, status: EtaStatus) {
  return unwrap(await supabase.rpc('lesson_eta', { p_lesson_id: lessonId, p_status: status }))
}

// ---- lessons recorded while the price was 0 (no charge, so no debt) ----
export async function unpricedLessonsCount(): Promise<number> {
  return Number(unwrap(await supabase.rpc('unpriced_lessons_count')) ?? 0)
}
/** Give every scheduled 0-priced lesson today's price. Waived no-shows stay waived. */
export async function priceUnpricedLessons(): Promise<number> {
  return Number(unwrap(await supabase.rpc('price_unpriced_lessons')) ?? 0)
}
