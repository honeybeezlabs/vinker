// End-to-end keys for documents. Everything here runs in the browser.
//
//  * Each person has an RSA-OAEP key pair. The private key never leaves the device except as an
//    encrypted backup that only the paper recovery code can open.
//  * Each file has its own AES-256-GCM key, wrapped (RSA-OAEP) for the two parties of the file.
//  * The recovery code is 128 random bits, shown once as 26 base32 characters. The backup key is
//    derived from it with PBKDF2 (the code is high-entropy, so the work factor is belt and braces).
import { ok as okWrite, unwrap, maybe } from './api'
import { supabase } from './supabase'

const RSA = { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' } as const
const PBKDF2_ITERATIONS = 310_000

// ---- encoding ---------------------------------------------------------------

export const b64 = (buf: ArrayBuffer | Uint8Array): string => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
export const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
/** 16 random bytes → "ABCD-EFGH-IJKL-MNOP-QRST-UVWX-YZ" (26 characters, 130 bits of room for 128). */
export function newRecoveryCode(bytes: Uint8Array = crypto.getRandomValues(new Uint8Array(16))): string {
  let bits = ''
  for (const b of bytes) bits += b.toString(2).padStart(8, '0')
  let out = ''
  for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]
  return out.match(/.{1,4}/g)!.join('-')
}
/** Accepts what a person types: any case, spaces or dashes, the usual look-alikes (0→O, 1→I, 8→B). */
export function normalizeRecoveryCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, '').replace(/0/g, 'O').replace(/1/g, 'I').replace(/8/g, 'B')
}
export const isRecoveryCode = (input: string) => /^[A-Z2-7]{26}$/.test(normalizeRecoveryCode(input))

// ---- key pairs --------------------------------------------------------------

export interface NewIdentity {
  /** What the server keeps, public. */
  publicJwk: JsonWebKey
  /** The private key, kept on the device and never extractable again. */
  privateKey: CryptoKey
  /** What the server keeps for recovery: useless without the code. */
  backup: string
  /** Shown to the person once. */
  recoveryCode: string
}

async function wrapPrivate(pkcs8: ArrayBuffer, code: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveBackupKey(code, salt, PBKDF2_ITERATIONS)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, pkcs8)
  return JSON.stringify({ v: 1, iter: PBKDF2_ITERATIONS, salt: b64(salt), iv: b64(iv), ct: b64(ct) })
}
async function deriveBackupKey(code: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(normalizeRecoveryCode(code)), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
const importPrivate = (pkcs8: ArrayBuffer) => crypto.subtle.importKey('pkcs8', pkcs8, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['unwrapKey', 'decrypt'])

export async function createIdentity(recoveryCode = newRecoveryCode()): Promise<NewIdentity> {
  const pair = await crypto.subtle.generateKey(RSA, true, ['encrypt', 'decrypt'])
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey)
  const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey)
  return { publicJwk, privateKey: await importPrivate(pkcs8), backup: await wrapPrivate(pkcs8, recoveryCode), recoveryCode }
}

/** Throws when the code is wrong (AES-GCM fails to authenticate). */
export async function restorePrivateKey(backup: string, code: string): Promise<CryptoKey> {
  const b = JSON.parse(backup) as { v: number; iter: number; salt: string; iv: string; ct: string }
  if (b.v !== 1) throw new Error('hege:key_backup_unsupported')
  const key = await deriveBackupKey(code, unb64(b.salt), b.iter)
  try {
    return await importPrivate(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(b.iv) }, key, unb64(b.ct)))
  } catch {
    throw new Error('hege:wrong_recovery_code')
  }
}

// ---- file keys --------------------------------------------------------------

export async function newFileKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])
}
export async function wrapFileKey(fileKey: CryptoKey, recipient: JsonWebKey): Promise<string> {
  const pub = await crypto.subtle.importKey('jwk', recipient, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])
  return b64(await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, pub, await crypto.subtle.exportKey('raw', fileKey)))
}
export async function unwrapFileKey(wrapped: string, privateKey: CryptoKey): Promise<CryptoKey> {
  const raw = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, privateKey, unb64(wrapped))
  // Extractable in memory only, so the instructor can wrap it for a party who published a key later.
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', true, ['encrypt', 'decrypt'])
}

// ---- where the private key lives on this device ----------------------------

const DB = 'winker-keys'
const STORE = 'private'
function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
async function idbDo<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await idb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = run(db.transaction(STORE, mode).objectStore(STORE))
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  } finally { db.close() }
}
export const loadLocalKey = (profileId: string) => idbDo<CryptoKey | undefined>('readonly', (s) => s.get(profileId))
export const saveLocalKey = (profileId: string, key: CryptoKey) => idbDo('readwrite', (s) => s.put(key, profileId)).then(() => undefined)
export const forgetLocalKey = (profileId: string) => idbDo('readwrite', (s) => s.delete(profileId)).then(() => undefined)

// ---- the server's half ------------------------------------------------------

export type KeyState = 'ready' | 'restore' | 'create'
/** ready: this device holds the key. restore: the server has a backup but this device does not. create: nobody has a key yet. */
export async function keyState(profileId: string): Promise<KeyState> {
  if (await loadLocalKey(profileId)) return 'ready'
  const pub = maybe(await supabase.from('doc_public_keys').select('profile_id').eq('profile_id', profileId).maybeSingle())
  return pub ? 'restore' : 'create'
}
/** Make a new identity: publish the public key and the backup, keep the private key here. Returns the code to show once. */
export async function setUpKeys(profileId: string): Promise<string> {
  const id = await createIdentity()
  okWrite(await supabase.rpc('publish_document_keys', { p_public_key: id.publicJwk as never, p_backup: id.backup }))
  await saveLocalKey(profileId, id.privateKey)
  return id.recoveryCode
}
/** Put the private key back on this device with the paper code. */
export async function restoreKeys(profileId: string, code: string): Promise<void> {
  if (!isRecoveryCode(code)) throw new Error('hege:wrong_recovery_code')
  const row = unwrap(await supabase.from('doc_key_backups').select('blob').eq('profile_id', profileId).single())
  await saveLocalKey(profileId, await restorePrivateKey(row.blob, code))
}
