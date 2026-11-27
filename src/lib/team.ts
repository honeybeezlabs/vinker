// A school owner and the instructors they employ. The owner runs an employee's diary by sending
// `x-acting-instructor` (see setActingInstructor in ./supabase); these calls are the team itself.
import { supabase, type Student } from './supabase'
import { maybe, ok, unwrap } from './api'
import type { TeamLesson, TeamMember } from './teamDay'
export type { TeamLesson, TeamMember, TeamRole } from './teamDay'

/** Me first, then the employees I manage. A lone instructor gets one row. */
export async function myTeam(): Promise<TeamMember[]> {
  return (maybe(await supabase.rpc('my_team')) ?? []) as TeamMember[]
}

/** Every lesson of the owner and their employees on one Israeli day. */
export async function teamDay(dayKey: string): Promise<TeamLesson[]> {
  return (maybe(await supabase.rpc('team_day', { p_day: dayKey })) ?? []) as TeamLesson[]
}

/** Move a student to another instructor of the team; their future lessons move too. */
export async function assignStudent(studentId: string, instructorId: string): Promise<Student> {
  return unwrap(await supabase.rpc('assign_student', { p_student_id: studentId, p_instructor_id: instructorId })) as Student
}

/** The employee becomes an independent partner: the owner gives up running their diary. */
export async function releaseEmployee(instructorId: string): Promise<void> {
  ok(await supabase.rpc('release_employee', { p_instructor_id: instructorId }))
}

/** The owner's invite token for a partner or an employee (reused until it expires). */
export async function teamInvite(role: 'instructor' | 'employee'): Promise<string> {
  return unwrap(await supabase.rpc('school_invite', { p_role: role })) as string
}

/** Which school, whose, and as what the invite joins. */
export async function teamInvitePreview(token: string): Promise<{ school_name: string; owner_name: string; role: string } | null> {
  const rows = maybe(await supabase.rpc('school_invite_preview', { p_token: token }))
  return rows?.[0] ?? null
}

/** The name of the school I belong to (members read their own school only). */
export async function mySchoolName(): Promise<string | null> {
  const row = maybe(await supabase.from('schools').select('name').limit(1).maybeSingle())
  return row?.name ?? null
}
