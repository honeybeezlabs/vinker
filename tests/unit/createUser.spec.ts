/// <reference types="node" />
// scripts/create-user.mjs: the pieces that decide what gets sent before anything is created.
import { describe, expect, it } from 'vitest'
import { generatePassword, normalizeBusinessId, normalizePhone, parseArgs, parseEnvFile, resolveKeys } from '../../scripts/create-user.mjs'

describe('create-user arguments', () => {
  it('reads --key value pairs and the two bare flags', () => {
    expect(parseArgs(['--role', 'student', '--name', 'נועה כהן', '--generate'])).toEqual({ role: 'student', name: 'נועה כהן', generate: true })
  })
  it('refuses a flag with no value instead of swallowing the next flag', () => {
    expect(() => parseArgs(['--email', '--role', 'student'])).toThrow('--email needs a value')
    expect(() => parseArgs(['student'])).toThrow('Unexpected argument')
  })
})

describe('env files', () => {
  it('reads KEY=VALUE lines, strips quotes and skips section headers and comments', () => {
    const env = parseEnvFile('cloudflare_x=1\n[Vinker]\n# note\nsupabase_project_id="abc123"\nsupabase_api_key=\'sb_publishable_x\'\n')
    expect(env).toEqual({ cloudflare_x: '1', supabase_project_id: 'abc123', supabase_api_key: 'sb_publishable_x' })
  })
  it('builds the project URL from a project id, and prefers an explicit URL', () => {
    expect(resolveKeys({ supabase_project_id: 'abc', supabase_api_key: 'pub', supabase_secret_key: 'sec' }))
      .toEqual({ url: 'https://abc.supabase.co', anon: 'pub', secret: 'sec' })
    expect(resolveKeys({ SUPABASE_URL: 'https://x.supabase.co/', supabase_project_id: 'abc' }).url).toBe('https://x.supabase.co')
  })
  it('leaves a missing key missing (the script stops before touching anything)', () => {
    expect(resolveKeys({ supabase_project_id: 'abc' }).secret).toBeUndefined()
  })
})

describe('phones', () => {
  it('stores an Israeli mobile the way the app does', () => {
    expect(normalizePhone('052-111-2233')).toBe('+972521112233')
    expect(normalizePhone('+972 52 111 2233')).toBe('+972521112233')
    expect(normalizePhone(undefined)).toBeNull()
  })
  it('refuses anything that is not an Israeli mobile', () => {
    expect(() => normalizePhone('03-1234567')).toThrow('Israeli mobile')
  })
})

describe('generated passwords', () => {
  it('are 20 characters with every kind and no look-alikes', () => {
    for (let i = 0; i < 50; i++) {
      const p = generatePassword()
      expect(p).toHaveLength(20)
      expect(p).toMatch(/[A-Z]/); expect(p).toMatch(/[a-z]/); expect(p).toMatch(/[2-9]/); expect(p).toMatch(/[!@#$%*\-_=+]/)
      expect(p).not.toMatch(/[01OIl]/)
    }
  })
  it('do not repeat', () => {
    expect(new Set(Array.from({ length: 200 }, () => generatePassword())).size).toBe(200)
  })
})

describe('business IDs', () => {
  it('keeps a valid number as nine digits, padding a short one', () => {
    expect(normalizeBusinessId('208854331')).toBe('208854331')
    expect(normalizeBusinessId('0000-0018')).toBe('000000018')
    expect(normalizeBusinessId(undefined)).toBeNull()
  })
  it('refuses a wrong check digit or a wrong length before any account exists', () => {
    expect(() => normalizeBusinessId('208854332')).toThrow('check digit')
    expect(() => normalizeBusinessId('1234')).toThrow('5 to 9 digits')
  })
})
