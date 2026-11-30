// The student's profile: restrictions on the road, the spoken language, and a photo.
// Photos live in the private `avatars` bucket at <instructor_id>/<student_id>.jpg and are shown
// through signed URLs, fetched in one batch per screen and cached until shortly before they expire.
import { reactive } from 'vue'
import { supabase } from './supabase'
import { unwrap } from './api'
import type { Student } from './supabase'

export const RESTRICTIONS = ['automatic_only', 'glasses', 'hearing', 'medical', 'anxiety', 'mobility', 'pregnancy', 'other'] as const
export type Restriction = (typeof RESTRICTIONS)[number]

const BUCKET = 'avatars'
const TTL_S = 3600
const urls = reactive(new Map<string, { url: string; until: number }>())
const pending = new Set<string>()

/** The cached signed URL of a photo path, if loaded. Reactive: a view re-renders when it arrives. */
export function photoUrl(path: string | null | undefined): string | null {
  if (!path) return null
  const hit = urls.get(path)
  return hit && hit.until > Date.now() ? hit.url : null
}

/** Sign every path not already cached, in one call. Failures leave the initials in place. */
export async function loadPhotos(paths: ReadonlyArray<string | null | undefined>): Promise<void> {
  const need = [...new Set(paths.filter((p): p is string => !!p))].filter((p) => !photoUrl(p) && !pending.has(p))
  if (!need.length) return
  need.forEach((p) => pending.add(p))
  try {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(need, TTL_S)
    if (error || !data) return
    const until = Date.now() + (TTL_S - 300) * 1000
    for (const row of data) if (row.path && row.signedUrl && !row.error) urls.set(row.path, { url: row.signedUrl, until })
  } finally {
    need.forEach((p) => pending.delete(p))
  }
}

export const photoPathFor = (s: Pick<Student, 'id' | 'instructor_id'>) => `${s.instructor_id}/${s.id}.jpg`

/** Upload (or replace) a student's photo. Returns the stored path. */
export async function uploadPhoto(s: Pick<Student, 'id' | 'instructor_id'>, blob: Blob): Promise<string> {
  const path = photoPathFor(s)
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' })
  if (error) throw new Error(error.message)
  urls.delete(path)
  return path
}

export async function removePhoto(path: string): Promise<void> {
  urls.delete(path)
  const { error } = await supabase.storage.from(BUCKET).remove([path])
  if (error) throw new Error(error.message)
}

/** The student sets their own spoken language and photo (Hebrew is stored as null). */
export async function updateMyProfile(spokenLanguage: string | null, photoPath: string | null): Promise<Student> {
  return unwrap(await supabase.rpc('update_my_profile', {
    p_spoken_language: (spokenLanguage ?? null) as string,
    p_photo_path: (photoPath ?? null) as string,
  })) as Student
}
