// Data access for the platform layer: licence grades, schools, documents and signatures,
// theory practice, language and notification delivery. Same conventions as api.ts.
import { supabase, type Tables } from './supabase'
import { maybe, ok, unwrap } from './api'
import type { Locale } from '@/i18n'
import { b64, loadLocalKey, newFileKey, unb64, unwrapFileKey, wrapFileKey } from './docCrypto'

export type School = Tables<'schools'>
// wrapped_keys is typed narrowly: the generated recursive Json type makes Vue templates blow the type depth.
export type DocumentRow = Omit<Tables<'documents'>, 'wrapped_keys'> & { wrapped_keys: Record<string, string> }
export type SignRequest = Tables<'sign_requests'>
export type TheoryAttempt = Tables<'theory_attempts'>
export type HeldLicence = Tables<'student_licences'>

// ---- licence grades --------------------------------------------------------

export async function listHeldLicences(studentId: string): Promise<HeldLicence[]> {
  return unwrap(await supabase.from('student_licences').select('*').eq('student_id', studentId).order('obtained_on'))
}
export async function addHeldLicence(studentId: string, category: string, obtainedOn: string) {
  ok(await supabase.from('student_licences').upsert({ student_id: studentId, category, obtained_on: obtainedOn }))
}
export async function removeHeldLicence(studentId: string, category: string) {
  ok(await supabase.from('student_licences').delete().eq('student_id', studentId).eq('category', category))
}
/** Move a student on to the next class; the current one is kept as held when it was passed. */
export async function upgradeLicence(studentId: string, category: string) {
  return unwrap(await supabase.rpc('upgrade_licence', { p_student_id: studentId, p_category: category }))
}
export type LicencePath = Tables<'licence_paths'>
export async function licencePaths(): Promise<LicencePath[]> {
  return unwrap(await supabase.from('licence_paths').select('*'))
}

// ---- schools ---------------------------------------------------------------

export interface SchoolOverview {
  id: string
  name: string
  is_owner: boolean
  owner_id: string
  members: Array<{ instructor_id: string; full_name: string; role: 'owner' | 'instructor'; joined_at: string; phone: string | null
    students: number | null; lessons_month: number | null; income_month: number | null }>
  vehicles: Array<{ id: string; name: string; plate: string | null; kind: string; licence_category: string; owner_id: string; owner_name: string }>
}
/** Null when the instructor is not in a school. */
export async function schoolOverview(): Promise<SchoolOverview | null> {
  return maybe(await supabase.rpc('school_overview')) as unknown as SchoolOverview | null
}
export async function createSchool(name: string): Promise<School> {
  return unwrap(await supabase.rpc('create_school', { p_name: name }))
}
export async function renameSchool(id: string, name: string) {
  ok(await supabase.from('schools').update({ name }).eq('id', id))
}
/** The owner's invite token (reused until it expires). */
export async function schoolInvite(): Promise<string> {
  return unwrap(await supabase.rpc('school_invite')) as string
}
export const schoolInviteUrl = (token: string) => `${window.location.origin}/school/${token}`
export async function schoolInvitePreview(token: string): Promise<{ school_name: string; owner_name: string } | null> {
  const rows = maybe(await supabase.rpc('school_invite_preview', { p_token: token }))
  return rows?.[0] ?? null
}
export async function joinSchool(token: string): Promise<School> {
  return unwrap(await supabase.rpc('join_school', { p_token: token }))
}
/** Leave, or (owner) remove a member. */
export async function leaveSchool(instructorId?: string) {
  ok(await supabase.rpc('leave_school', { p_instructor_id: instructorId }))
}
export async function shareVehicle(vehicleId: string, shared: boolean) {
  return unwrap(await supabase.rpc('share_vehicle', { p_vehicle_id: vehicleId, p_shared: shared }))
}
export type BoardRow = { vehicle_id: string; vehicle_name: string; starts_at: string; ends_at: string; instructor_id: string; instructor_name: string; mine: boolean }
/** Who has which shared vehicle when, between two Israel date keys (inclusive). */
export async function vehicleBoard(fromKey: string, toKey: string): Promise<BoardRow[]> {
  return unwrap(await supabase.rpc('vehicle_board', { p_from: fromKey, p_to: toKey }))
}

// ---- documents (end-to-end encrypted in the browser) -----------------------
// Key handling lives in docCrypto.ts: a file key per file, wrapped for the student and their
// instructor, private keys only on their devices.

export const DOCUMENT_KINDS = ['id_card', 'green_form', 'medical', 'theory', 'licence', 'other'] as const
export type DocumentKind = (typeof DOCUMENT_KINDS)[number]
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024

export async function listDocuments(studentId?: string): Promise<DocumentRow[]> {
  let q = supabase.from('documents').select('*').order('created_at', { ascending: false })
  if (studentId) q = q.eq('student_id', studentId)
  return unwrap(await q) as unknown as DocumentRow[]
}

interface Recipients { instructor_id: string; instructor_key: JsonWebKey | null; student_profile_id: string | null; student_key: JsonWebKey | null }
async function recipients(studentId: string): Promise<Recipients> {
  const rows = unwrap(await supabase.rpc('document_recipients', { p_student_id: studentId })) as unknown as Recipients[]
  if (!rows[0]) throw new Error('hege:forbidden')
  return rows[0]
}
/** Wrap a file key for everyone who may read the file and has published a key. */
async function wrapForParties(fileKey: CryptoKey, r: Recipients): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  if (r.instructor_key) out[r.instructor_id] = await wrapFileKey(fileKey, r.instructor_key)
  if (r.student_profile_id && r.student_key) out[r.student_profile_id] = await wrapFileKey(fileKey, r.student_key)
  return out
}

/** Encrypt and upload. `instructorId` + `studentId` decide the folder the storage rules check. */
export async function uploadDocument(o: { instructorId: string; studentId: string; uploadedBy: string; kind: DocumentKind; title: string; file: File }): Promise<DocumentRow> {
  if (o.file.size > MAX_DOCUMENT_BYTES) throw new Error('hege:file_too_large')
  const r = await recipients(o.studentId)
  // Both parties must be able to read what is uploaded, or the file would be lost to one of them.
  if (!r.instructor_key) throw new Error('hege:recipient_keys_missing')
  if (r.student_profile_id && !r.student_key) throw new Error('hege:recipient_keys_missing')
  const fileKey = await newFileKey()
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, fileKey, await o.file.arrayBuffer())
  const wrapped = await wrapForParties(fileKey, r)
  const path = `${o.instructorId}/${o.studentId}/${crypto.randomUUID()}`
  const up = await supabase.storage.from('documents').upload(path, new Blob([cipher], { type: 'application/octet-stream' }), { contentType: 'application/octet-stream', upsert: false })
  if (up.error) throw new Error(up.error.message)
  try {
    return unwrap(await supabase.from('documents').insert({
      instructor_id: o.instructorId, student_id: o.studentId, kind: o.kind, title: o.title.trim() || o.file.name,
      path, mime: o.file.type || 'application/octet-stream', size: o.file.size, key: null, wrapped_keys: wrapped, iv: b64(iv), uploaded_by: o.uploadedBy,
    }).select().single())
  } catch (e) {
    await supabase.storage.from('documents').remove([path])
    throw e
  }
}

/** Download and decrypt with this device's private key; returns a Blob of the original type. */
export async function openDocument(doc: DocumentRow, myProfileId: string): Promise<Blob> {
  const res = await supabase.storage.from('documents').download(doc.path)
  if (res.error || !res.data) throw new Error(res.error?.message ?? 'hege:not_found')
  const cipher = await res.data.arrayBuffer()
  const wrapped = doc.wrapped_keys[myProfileId]
  let fileKey: CryptoKey
  if (wrapped) {
    const priv = await loadLocalKey(myProfileId)
    if (!priv) throw new Error('hege:keys_locked')
    try { fileKey = await unwrapFileKey(wrapped, priv) } catch { throw new Error('hege:keys_locked') }
  } else if (doc.key) {
    // Saved before end-to-end keys: the server still holds this one's key.
    fileKey = await crypto.subtle.importKey('raw', unb64(doc.key), 'AES-GCM', true, ['encrypt', 'decrypt'])
  } else {
    throw new Error('hege:no_access_to_file')
  }
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(doc.iv) }, fileKey, cipher)
  if (doc.instructor_id === myProfileId) void rewrapIfNeeded(doc, fileKey)
  return new Blob([plain], { type: doc.mime })
}
/** The instructor brings old files up to date: wrap for both parties, then drop the server-readable key. */
async function rewrapIfNeeded(doc: DocumentRow, fileKey: CryptoKey): Promise<void> {
  try {
    const have = doc.wrapped_keys
    const r = await recipients(doc.student_id)
    const wanted = [r.instructor_key ? r.instructor_id : null, r.student_key ? r.student_profile_id : null].filter((x): x is string => !!x)
    const missing = wanted.filter((id) => !have[id])
    if (!missing.length && !doc.key) return
    // A legacy key can only be dropped once the file is wrapped for everyone who can read it.
    const everyone = !r.student_profile_id || !!r.student_key
    if (doc.key && !everyone) return
    const next = { ...have, ...(await wrapForParties(fileKey, r)) }
    await supabase.from('documents').update({ wrapped_keys: next, key: everyone ? null : doc.key }).eq('id', doc.id)
  } catch { /* best effort: opening never fails because of housekeeping */ }
}

export async function deleteDocument(doc: { id: string; path: string }) {
  ok(await supabase.from('documents').delete().eq('id', doc.id))
  await supabase.storage.from('documents').remove([doc.path])
}

// ---- signatures ------------------------------------------------------------

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
export type SignTemplate = 'health' | 'service' | 'parent' | 'cancellation' | 'custom'
export async function listSignRequests(studentId?: string): Promise<SignRequest[]> {
  let q = supabase.from('sign_requests').select('*').order('created_at', { ascending: false })
  if (studentId) q = q.eq('student_id', studentId)
  return unwrap(await q)
}
export async function getSignRequest(id: string): Promise<SignRequest | null> {
  return maybe(await supabase.from('sign_requests').select('*').eq('id', id).maybeSingle())
}
export async function sendSignRequest(o: { instructorId: string; studentId: string; template: SignTemplate; title: string; body: string }): Promise<SignRequest> {
  return unwrap(await supabase.from('sign_requests').insert({
    instructor_id: o.instructorId, student_id: o.studentId, template: o.template, title: o.title, body: o.body, body_sha256: await sha256Hex(o.body),
  }).select().single())
}
export async function withdrawSignRequest(id: string) {
  ok(await supabase.from('sign_requests').delete().eq('id', id))
}
/** The student signs exactly the text they were shown: its hash goes with the signature. */
export async function signDocument(req: SignRequest, signerName: string, signaturePng: string): Promise<SignRequest> {
  return unwrap(await supabase.rpc('sign_document', {
    p_request_id: req.id, p_body_sha256: await sha256Hex(req.body), p_signer_name: signerName, p_signature: signaturePng,
    p_agent: navigator.userAgent.slice(0, 400),
  }))
}

// ---- theory practice -------------------------------------------------------

export interface TheoryQuestion { id: number; q: string; a: string[]; c: number; img: string | null; cats: string[]; topic: string | null }
const bankCache = new Map<Locale, Promise<TheoryQuestion[]>>()
/** The Ministry's official bank, synced to /theory/<locale>.json by scripts/sync-theory.mjs. */
export function theoryBank(l: Locale): Promise<TheoryQuestion[]> {
  let p = bankCache.get(l)
  if (!p) {
    p = fetch(`/theory/${l}.json`).then(async (r) => {
      if (!r.ok) throw new Error('hege:not_found')
      return ((await r.json()) as { questions: TheoryQuestion[] }).questions
    })
    p.catch(() => bankCache.delete(l))
    bankCache.set(l, p)
  }
  return p
}
export async function saveTheoryAttempt(studentId: string, a: { category: string; total: number; correct: number; exam: boolean; seconds: number | null }) {
  ok(await supabase.from('theory_attempts').insert({ student_id: studentId, ...a }))
}
export async function listTheoryAttempts(studentId: string, limit = 20): Promise<TheoryAttempt[]> {
  return unwrap(await supabase.from('theory_attempts').select('*').eq('student_id', studentId).order('created_at', { ascending: false }).limit(limit))
}

// ---- language and delivery -------------------------------------------------

export async function savePreferences(profileId: string, patch: { locale?: Locale; notify_push?: boolean; notify_sms?: boolean }) {
  ok(await supabase.from('profiles').update(patch).eq('id', profileId))
}
export async function myPreferences(profileId: string): Promise<{ locale: Locale; notify_push: boolean; notify_sms: boolean; phone: string | null } | null> {
  return maybe(await supabase.from('profiles').select('locale, notify_push, notify_sms, phone').eq('id', profileId).maybeSingle()) as never
}
export async function savePushSubscription(profileId: string, sub: PushSubscription) {
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
  ok(await supabase.from('push_subscriptions').upsert({
    profile_id: profileId, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_agent: navigator.userAgent.slice(0, 400),
  }, { onConflict: 'endpoint' }))
}
export async function removePushSubscription(endpoint: string) {
  ok(await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint))
}
export async function hasPushSubscription(profileId: string): Promise<boolean> {
  const r = maybe(await supabase.from('push_subscriptions').select('id').eq('profile_id', profileId).limit(1))
  return !!r?.length
}
