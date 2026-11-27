import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

if (!url || !anonKey) {
  throw new Error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY — copy .env.example to .env.local')
}

// A school owner can run an employee's diary. While they do, every REST/RPC request carries
// `x-acting-instructor`; the database honours it only for an owner acting for their own employee
// (private.acting_instructor) and ignores it otherwise.
let actingInstructor: string | null = null
export function setActingInstructor(id: string | null) { actingInstructor = id }
export const getActingInstructor = () => actingInstructor

const actingFetch: typeof fetch = (input, init) => {
  const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (!actingInstructor || !href.includes('/rest/v1/')) return fetch(input, init)
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
  headers.set('x-acting-instructor', actingInstructor)
  return fetch(input, { ...init, headers })
}

export const supabase = createClient<Database>(url, anonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  global: { fetch: actingFetch },
})

export type Tables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row']
export type Profile = Tables<'profiles'>
export type Instructor = Tables<'instructors'>
export type Student = Tables<'students'>
export type Lesson = Tables<'lessons'>
export type Availability = Tables<'instructor_availability'>
export type BlockedTime = Tables<'blocked_times'>
export type Invitation = Tables<'invitations'>
export type Vehicle = Tables<'vehicles'>
export type VehicleLog = Tables<'vehicle_logs'>
export type Note = Tables<'notes'>
export type Skill = Tables<'skills'>
export type Transaction = Tables<'transactions'>
export type Licensing = Tables<'student_licensing'>
export type AppNotification = Tables<'notifications'>
