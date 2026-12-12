// The instructor's public join page (/t/<slug>) and the requests it brings in.
// Reads of the page go through public_instructor_page (anon-safe fields only); a request goes
// through request_to_join (rate-limited in Postgres). The instructor reads and edits their own
// page row and requests through RLS.
import { locale, t } from '@/i18n'
import { supabase, type Tables } from './supabase'
import { maybe, ok, unwrap } from './api'
import type { Student } from './supabase'

// services is jsonb (Json in the generated types, which Vue's ref unwrapping cannot resolve): typed here.
export type InstructorPage = Omit<Tables<'instructor_pages'>, 'services'> & { services: PageService[] }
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
  // The business page (2026-12-12)
  template: PageTemplate
  photo_url: string | null
  cover_url: string | null
  phone: string | null
  show_phone: boolean
  whatsapp: boolean
  email: string | null
  website: string | null
  instagram: string | null
  facebook: string | null
  tiktok: string | null
  languages: string[]
  years_experience: number | null
  services: PageService[]
}

export type PageTemplate = 'night' | 'road' | 'sunrise' | 'paper' | 'track' | 'city'
export const PAGE_TEMPLATES: readonly PageTemplate[] = ['night', 'road', 'track', 'city', 'sunrise', 'paper']
export interface PageService { title: string; price?: number | null; note?: string | null }

/** Public URL of an image in the public `pages` bucket. */
export function pageImageUrl(path: string | null | undefined): string | null {
  if (!path) return null
  return supabase.storage.from('pages').getPublicUrl(path).data.publicUrl
}

/** Upload a page image (already resized in the browser) into my own folder. */
export async function uploadPageImage(instructorId: string, kind: 'photo' | 'cover', blob: Blob): Promise<string> {
  const path = `${instructorId}/${kind}-${Date.now()}.jpg`
  const { error } = await supabase.storage.from('pages').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false })
  if (error) throw new Error(error.message)
  return path
}

export async function slugAvailable(slug: string): Promise<boolean> {
  return !!unwrap(await supabase.rpc('slug_available', { p_slug: slug }))
}

/** The business page lives at the root: vinker.honeybeez.io/<slug> (the old /t/<slug> redirects). */
export const pageUrl = (slug: string) => `${window.location.origin}/${slug}`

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
    registry: (d.registry as PublicPage['registry']) ?? null,
    template: (PAGE_TEMPLATES as readonly string[]).includes(String(d.template)) ? (d.template as PageTemplate) : 'night',
    photo_url: pageImageUrl(d.photo_path as string | null),
    cover_url: pageImageUrl(d.cover_path as string | null),
    phone: (d.phone as string | null) ?? null,
    show_phone: d.show_phone === true,
    whatsapp: d.whatsapp === true,
    email: (d.email as string | null) ?? null,
    website: (d.website as string | null) ?? null,
    instagram: (d.instagram as string | null) ?? null,
    facebook: (d.facebook as string | null) ?? null,
    tiktok: (d.tiktok as string | null) ?? null,
    languages: Array.isArray(d.languages) ? (d.languages as string[]) : [],
    years_experience: d.years_experience == null ? null : Number(d.years_experience),
    services: Array.isArray(d.services) ? (d.services as PageService[]) : [],
  }
}

/** My own page as the public would see it, for previewing a draft (registry is left out). */
export function previewFromRow(row: InstructorPage, me: { name: string; phone: string | null; business_name: string | null; lesson_price: number | null; lesson_minutes: number | null }, categories: string[]): PublicPage {
  const phoneShown = row.show_phone || row.whatsapp
  return {
    slug: row.slug, name: me.name, business_name: me.business_name, headline: row.headline, area: row.area, about: row.about,
    price: row.show_price ? me.lesson_price : null, lesson_minutes: me.lesson_minutes, categories, registry: null,
    template: (PAGE_TEMPLATES as readonly string[]).includes(row.template) ? (row.template as PageTemplate) : 'night',
    photo_url: pageImageUrl(row.photo_path), cover_url: pageImageUrl(row.cover_path),
    phone: phoneShown ? me.phone : null, show_phone: row.show_phone, whatsapp: row.whatsapp,
    email: row.email, website: row.website, instagram: row.instagram, facebook: row.facebook, tiktok: row.tiktok,
    languages: row.languages ?? [], years_experience: row.years_experience,
    services: row.show_price ? row.services : row.services.map(({ price: _p, ...rest }) => rest),
  }
}

/** A vCard 3.0 for "save contact": name, business, phone (only when the page shows it), links. */
export function vcard(p: PublicPage, url: string, note: string): string {
  const esc = (v: string) => v.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1')
  const [first, ...rest] = p.name.trim().split(/\s+/)
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', `N:${esc(rest.join(' '))};${esc(first ?? '')};;;`, `FN:${esc(p.name)}`]
  if (p.business_name) lines.push(`ORG:${esc(p.business_name)}`)
  if (p.phone) lines.push(`TEL;TYPE=CELL:${p.phone}`)
  if (p.email) lines.push(`EMAIL:${p.email}`)
  lines.push(`URL:${url}`)
  if (p.website) lines.push(`URL:${p.website}`)
  lines.push(`NOTE:${esc(note)}`, 'END:VCARD')
  return lines.join('\r\n')
}

export async function requestToJoin(input: { slug: string; name: string; phone: string; category: string; message?: string | null }) {
  ok(await supabase.rpc('request_to_join', {
    p_slug: input.slug, p_full_name: input.name, p_phone: input.phone, p_category: input.category, p_message: input.message || undefined,
  }))
}

// ---- the instructor's side ------------------------------------------------

export async function myPage(instructorId: string): Promise<InstructorPage | null> {
  return maybe(await supabase.from('instructor_pages').select('*').eq('instructor_id', instructorId).maybeSingle()) as unknown as InstructorPage | null
}

/** My page row by slug, to tell "my page is switched off" from "no such page". */
export async function myPageBySlug(instructorId: string, slug: string): Promise<InstructorPage | null> {
  return maybe(await supabase.from('instructor_pages').select('*').eq('instructor_id', instructorId).eq('slug', slug.toLowerCase()).maybeSingle()) as unknown as InstructorPage | null
}

export interface PageInput {
  slug: string; enabled: boolean; headline: string | null; area: string | null; about: string | null; show_price: boolean
  template?: PageTemplate; photo_path?: string | null; cover_path?: string | null; show_phone?: boolean; whatsapp?: boolean
  email?: string | null; website?: string | null; instagram?: string | null; facebook?: string | null; tiktok?: string | null
  languages?: string[]; years_experience?: number | null; services?: PageService[]
}

/** Create or update my page. A slug someone else holds comes back as `hege:slug_taken`. */
export async function savePage(instructorId: string, input: PageInput): Promise<InstructorPage> {
  const row = { instructor_id: instructorId, ...input, updated_at: new Date().toISOString() } as unknown as Tables<'instructor_pages'>
  const r = await supabase.from('instructor_pages').upsert(row, { onConflict: 'instructor_id' }).select().single()
  if (r.error && (r.error.code === '23505' || /duplicate key|unique/i.test(r.error.message))) throw new Error('hege:slug_taken')
  if (r.error && (r.error.code === '23514' || /check constraint/i.test(r.error.message))) throw new Error('hege:slug_invalid')
  return unwrap(r) as unknown as InstructorPage
}

/** Switch the page on or off without touching the rest. */
export async function setPageEnabled(instructorId: string, enabled: boolean): Promise<InstructorPage> {
  return unwrap(await supabase.from('instructor_pages').update({ enabled }).eq('instructor_id', instructorId).select().single()) as unknown as InstructorPage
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
