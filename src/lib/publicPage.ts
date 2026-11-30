// The instructor's public join page (/t/<slug>) and the requests it brings in.
// Reads of the page go through public_instructor_page (anon-safe fields only); a request goes
// through request_to_join (rate-limited in Postgres). The instructor reads and edits their own
// page row and requests through RLS.
import { locale, t } from '@/i18n'
import { supabase, type Tables } from './supabase'
import { maybe, ok, unwrap } from './api'
import type { Student } from './supabase'

export type InstructorPage = Tables<'instructor_pages'>
export type JoinRequest = Tables<'join_requests'>

/** What anyone may see of an enabled page. */
export interface PublicPage {
  slug: string
  name: string
  business_name: string | null
  headline: string | null
  area: string | null
  about: string | null
  price: number | null
  lesson_minutes: number | null
  categories: string[]
  /** The licensed school from the Ministry registry, checked on the server. */
  registry?: { school: string; code: number; status: 'linked' | 'verified' } | null
}

export const pageUrl = (slug: string) => `${window.location.origin}/t/${slug}`

export async function publicPage(slug: string): Promise<PublicPage | null> {
  const data = maybe(await supabase.rpc('public_instructor_page', { p_slug: slug }))
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const d = data as Record<string, unknown>
  return {
    slug: String(d.slug ?? slug),
    name: String(d.name ?? ''),
    business_name: (d.business_name as string | null) ?? null,
    headline: (d.headline as string | null) ?? null,
    area: (d.area as string | null) ?? null,
    about: (d.about as string | null) ?? null,
    price: d.price == null ? null : Number(d.price),
    lesson_minutes: d.lesson_minutes == null ? null : Number(d.lesson_minutes),
    categories: Array.isArray(d.categories) ? (d.categories as string[]) : [],
  }
}

export async function requestToJoin(input: { slug: string; name: string; phone: string; category: string; message?: string | null }) {
  ok(await supabase.rpc('request_to_join', {
    p_slug: input.slug, p_full_name: input.name, p_phone: input.phone, p_category: input.category, p_message: input.message || undefined,
  }))
}

// ---- the instructor's side ------------------------------------------------

export async function myPage(instructorId: string): Promise<InstructorPage | null> {
  return maybe(await supabase.from('instructor_pages').select('*').eq('instructor_id', instructorId).maybeSingle())
}

/** My page row by slug, to tell "my page is switched off" from "no such page". */
export async function myPageBySlug(instructorId: string, slug: string): Promise<InstructorPage | null> {
  return maybe(await supabase.from('instructor_pages').select('*').eq('instructor_id', instructorId).eq('slug', slug.toLowerCase()).maybeSingle())
}

export type PageInput = Pick<InstructorPage, 'slug' | 'enabled' | 'headline' | 'area' | 'about' | 'show_price'>

/** Create or update my page. A slug someone else holds comes back as `hege:slug_taken`. */
export async function savePage(instructorId: string, input: PageInput): Promise<InstructorPage> {
  const r = await supabase.from('instructor_pages').upsert({ instructor_id: instructorId, ...input }, { onConflict: 'instructor_id' }).select().single()
  if (r.error && (r.error.code === '23505' || /duplicate key|unique/i.test(r.error.message))) throw new Error('hege:slug_taken')
  if (r.error && (r.error.code === '23514' || /check constraint/i.test(r.error.message))) throw new Error('hege:slug_invalid')
  return unwrap(r)
}

/** Switch the page on or off without touching the rest. */
export async function setPageEnabled(instructorId: string, enabled: boolean): Promise<InstructorPage> {
  return unwrap(await supabase.from('instructor_pages').update({ enabled }).eq('instructor_id', instructorId).select().single())
}

/** The classes the page shows: those of my active, non-sample vehicles (as the database does). */
export async function myPageClasses(instructorId: string): Promise<string[]> {
  const rows = unwrap(await supabase.from('vehicles').select('licence_category').eq('instructor_id', instructorId).eq('active', true).eq('is_demo', false))
  return [...new Set(rows.map((r) => r.licence_category).filter((c): c is string => !!c))]
}

export async function newJoinRequests(): Promise<JoinRequest[]> {
  return unwrap(await supabase.from('join_requests').select('*').eq('status', 'new').order('created_at', { ascending: false }).limit(30))
}

export async function acceptJoinRequest(id: string): Promise<Student> {
  return unwrap(await supabase.rpc('accept_join_request', { p_request_id: id })) as Student
}

export async function dismissJoinRequest(id: string) {
  ok(await supabase.from('join_requests').update({ status: 'dismissed' }).eq('id', id))
}

// ---- small words ----------------------------------------------------------

/** "לפני 3 שעות" / "3 часа назад" / "قبل 3 ساعات", in the current language. */
export function timeAgo(iso: string, now = new Date()): string {
  const s = Math.round((new Date(iso).getTime() - now.getTime()) / 1000)
  if (Math.abs(s) < 60) return t('publicPage.requests.justNow')
  const rtf = new Intl.RelativeTimeFormat(locale.value === 'ar' ? 'ar-u-nu-latn' : locale.value, { numeric: 'auto' })
  const steps: Array<[Intl.RelativeTimeFormatUnit, number]> = [['minute', 60], ['hour', 3600], ['day', 86400], ['week', 604800]]
  let unit: Intl.RelativeTimeFormatUnit = 'minute'
  let size = 60
  for (const [u, sec] of steps) if (Math.abs(s) >= sec) { unit = u; size = sec }
  return rtf.format(Math.round(s / size), unit)
}
