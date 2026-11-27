import { describe, expect, it } from 'vitest'
import { createIdentity, isRecoveryCode, newFileKey, newRecoveryCode, normalizeRecoveryCode, restorePrivateKey, unwrapFileKey, wrapFileKey } from '@/lib/docCrypto'

describe('recovery code', () => {
  it('is 26 base32 characters in groups of four, and fixed bytes give a fixed code', () => {
    const c = newRecoveryCode(new Uint8Array(16))
    expect(c).toBe('AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AA')
    expect(isRecoveryCode(newRecoveryCode())).toBe(true)
    expect(new Set(Array.from({ length: 50 }, () => newRecoveryCode())).size).toBe(50)
  })
  it('forgives case, spaces, dashes and look-alikes when typed', () => {
    expect(normalizeRecoveryCode('abcd efgh-ijkl')).toBe('ABCDEFGHIJKL')
    expect(normalizeRecoveryCode('0O1I8B')).toBe('OOIIBB')
    expect(isRecoveryCode('short')).toBe(false)
    expect(isRecoveryCode('AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-A!')).toBe(false)
  })
})

describe('identity, backup and file keys', () => {
  it('a new identity can be restored from its backup with the code, and not without it', async () => {
    const id = await createIdentity()
    expect(JSON.parse(id.backup).v).toBe(1)
    // The backup must not contain the private key in the clear.
    expect(id.backup).not.toMatch(/PRIVATE|"d":/)
    const restored = await restorePrivateKey(id.backup, id.recoveryCode.toLowerCase().replace(/-/g, ' '))
    const fileKey = await newFileKey()
    const wrapped = await wrapFileKey(fileKey, id.publicJwk)
    const back = await unwrapFileKey(wrapped, restored)
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, fileKey, new TextEncoder().encode('תעודת זהות'))
    expect(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, back, cipher))).toBe('תעודת זהות')
    await expect(restorePrivateKey(id.backup, newRecoveryCode())).rejects.toThrow(/wrong_recovery_code/)
  }, 30_000)

  it('a file wrapped for one person cannot be opened with another person\'s key', async () => {
    const a = await createIdentity()
    const b = await createIdentity()
    const wrapped = await wrapFileKey(await newFileKey(), a.publicJwk)
    await expect(unwrapFileKey(wrapped, b.privateKey)).rejects.toBeTruthy()
    await expect(unwrapFileKey(wrapped, a.privateKey)).resolves.toBeTruthy()
  }, 30_000)

  it('the private key kept on the device cannot be exported again', async () => {
    const id = await createIdentity()
    await expect(crypto.subtle.exportKey('pkcs8', id.privateKey)).rejects.toBeTruthy()
  })
})
