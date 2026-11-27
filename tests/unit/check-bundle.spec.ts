/// <reference types="node" />
// scripts/check-bundle.mjs must pass a bundle that only carries the anon / publishable key and
// fail on anything that would let a browser act with server rights.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = (payload: object) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.c2lnbmF0dXJlLW5vdC1jaGVja2Vk`

function scan(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'hege-bundle-'))
  mkdirSync(join(dir, 'assets'))
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), body)
  // An empty env: the developer's own secret variables must not decide the result.
  const r = spawnSync(process.execPath, ['scripts/check-bundle.mjs', dir], { encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } })
  return { code: r.status, out: `${r.stdout}${r.stderr}` }
}

describe('check-bundle', () => {
  it('passes the anon key and a publishable key', () => {
    const r = scan({ 'assets/index.js': `const k="${jwt({ iss: 'supabase', ref: 'abcdefghijklmnopqrst', role: 'anon' })}";const p="sb_publishable_abcdefghijklmnop"` })
    expect(r.code).toBe(0)
    expect(r.out).toContain('anon JWT for project abcdefghijklmnopqrst')
  })

  it('fails on a service-role JWT', () => {
    const r = scan({ 'assets/index.js': `const k="${jwt({ iss: 'supabase', role: 'service_role' })}"` })
    expect(r.code).toBe(1)
    expect(r.out).toContain('role "service_role"')
  })

  it('fails on an sb_secret_ key, a connection string and the local JWT secret', () => {
    const r = scan({
      'assets/a.js': 'const s="sb_secret_abcdefghijklmnop"',
      'assets/b.js': 'const d="postgresql://postgres:pw@db.example.supabase.co:5432/postgres"',
      'index.html': '<script>super-secret-jwt-token-with-at-least-32-characters-long</script>',
    })
    expect(r.code).toBe(1)
    expect(r.out).toContain('Supabase secret key')
    expect(r.out).toContain('connection string')
    expect(r.out).toContain('local Supabase JWT secret')
  })

  it('never prints a found secret in full', () => {
    const secret = 'sb_secret_THIS_MUST_NOT_BE_ECHOED_1234'
    const r = scan({ 'assets/a.js': `const s="${secret}"` })
    expect(r.out).not.toContain(secret)
  })
})
