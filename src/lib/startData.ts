// The reads behind the first-steps card, and the sample-data switch. All under RLS: each query
// counts only the signed-in instructor's own rows. Head-only counts: no rows travel.
import { supabase } from './supabase'
import type { StartFacts } from './gettingStarted'

type CountResult = { count: number | null; error: { message: string } | null }
const counted = (r: CountResult) => {
  if (r.error) throw new Error(r.error.message)
  return r.count ?? 0
}
const head = { count: 'exact', head: true } as const

export async function startFacts(userId: string, invitedHere: boolean): Promise<StartFacts> {
  const [hours, vehicles, students, joined, demo, general, accepted, lessons, page, key] = await Promise.all([
    supabase.from('instructor_availability').select('id', head).eq('instructor_id', userId),
    supabase.from('vehicles').select('id', head).eq('instructor_id', userId).eq('is_demo', false),
    supabase.from('students').select('id', head).eq('instructor_id', userId).eq('is_demo', false),
    supabase.from('students').select('id', head).eq('instructor_id', userId).eq('is_demo', false).not('profile_id', 'is', null),
    supabase.from('students').select('id', head).eq('instructor_id', userId).eq('is_demo', true),
    supabase.from('invitations').select('id', head).eq('instructor_id', userId).is('student_id', null),
    supabase.from('invitations').select('id', head).eq('instructor_id', userId).not('accepted_at', 'is', null),
    supabase.from('lessons').select('id, student:students!inner(is_demo)', head).eq('instructor_id', userId).eq('student.is_demo', false),
    supabase.from('instructor_pages').select('enabled').eq('instructor_id', userId).maybeSingle(),
    supabase.from('doc_public_keys').select('profile_id').eq('profile_id', userId).maybeSingle(),
  ])
  if (page.error) throw new Error(page.error.message)
  if (key.error) throw new Error(key.error.message)
  return {
    hours: counted(hours),
    vehicles: counted(vehicles),
    students: counted(students),
    joined: counted(joined),
    demo: counted(demo),
    generalInvites: counted(general),
    acceptedInvites: counted(accepted),
    invitedHere,
    lessons: counted(lessons),
    page: !!page.data?.enabled,
    docKey: !!key.data,
  }
}

/** How many sample students are in the account (drives the "sample data" banner). */
export async function demoCount(userId: string): Promise<number> {
  return counted(await supabase.from('students').select('id', head).eq('instructor_id', userId).eq('is_demo', true))
}

/** Four sample students with lessons, money and a note. Refuses a second load (hege:demo_exists). */
export async function loadDemoData(): Promise<number> {
  const { data, error } = await supabase.rpc('load_demo_data')
  if (error) throw new Error(error.message)
  return data ?? 0
}

/** Remove every sample row; real students stay. */
export async function clearDemoData(): Promise<void> {
  const { error } = await supabase.rpc('clear_demo_data')
  if (error) throw new Error(error.message)
}
