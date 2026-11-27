// One thread per student, between the student and their instructor. The database sets the
// sender and notifies the other side; reading marks the thread (and its bell rows) read.
import { supabase } from './supabase'
import { unwrap } from './api'
import { dateKey } from './time'
import type { Database } from './database.types'

export type Message = Database['public']['Tables']['messages']['Row']
export const MAX_MESSAGE = 2000

export async function listMessages(studentId: string, limit = 300): Promise<Message[]> {
  const rows = unwrap(await supabase.from('messages').select('*').eq('student_id', studentId).order('created_at', { ascending: false }).limit(limit))
  return rows.reverse()
}

/** Send. `instructorId` must be the student's instructor; the server checks it and sets the sender. */
export async function sendMessage(studentId: string, instructorId: string, senderId: string, body: string): Promise<Message> {
  const text = body.trim().slice(0, MAX_MESSAGE)
  return unwrap(await supabase.from('messages').insert({ student_id: studentId, instructor_id: instructorId, sender_id: senderId, body: text }).select().single())
}

export async function markMessagesRead(studentId: string): Promise<void> {
  const { error } = await supabase.rpc('mark_messages_read', { p_student_id: studentId })
  if (error) throw new Error(error.message)
}

/** Messages to me not read yet: in one thread, or in all of mine. */
export async function unreadMessages(meId: string, studentId?: string): Promise<number> {
  let q = supabase.from('messages').select('id', { count: 'exact', head: true }).neq('sender_id', meId).is('read_at', null)
  if (studentId) q = q.eq('student_id', studentId)
  const { count, error } = await q
  if (error) throw new Error(error.message)
  return count ?? 0
}

/** Live updates for a thread (or every thread I can read). Returns an unsubscribe. */
export function onMessages(fn: (m: Message, event: 'INSERT' | 'UPDATE') => void, studentId?: string): () => void {
  const channel = supabase
    .channel(`messages-live-${studentId ?? 'all'}-${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', ...(studentId ? { filter: `student_id=eq.${studentId}` } : {}) },
      (p) => { if (p.eventType === 'INSERT' || p.eventType === 'UPDATE') fn(p.new as Message, p.eventType) })
    .subscribe()
  return () => { void supabase.removeChannel(channel) }
}

/** Messages grouped by Israeli calendar day, oldest first, for the day separators. */
export function groupByDay<T extends { created_at: string }>(list: readonly T[]): Array<{ day: string; items: T[] }> {
  const out: Array<{ day: string; items: T[] }> = []
  for (const m of list) {
    const day = dateKey(m.created_at)
    const last = out[out.length - 1]
    if (last && last.day === day) last.items.push(m)
    else out.push({ day, items: [m] })
  }
  return out
}

/** Add or replace a message by id, keeping the list in time order. */
export function upsertMessage(list: readonly Message[], m: Message): Message[] {
  const i = list.findIndex((x) => x.id === m.id)
  if (i >= 0) return list.map((x, j) => (j === i ? m : x))
  return [...list, m].sort((a, b) => a.created_at.localeCompare(b.created_at))
}
