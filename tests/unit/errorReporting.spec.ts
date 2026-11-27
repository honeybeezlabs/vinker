import { describe, expect, it, vi } from 'vitest'
import { MAX_REPORTS, buildReport, createReporter, fingerprint, isNoise, scrubText, scrubUrl, type ErrorReport } from '@/lib/errorReporting'

describe('scrubUrl', () => {
  it('keeps only the path: no origin, query or hash', () => {
    expect(scrubUrl('https://app.example/i/calendar?day=2026-11-27&token=abc#x')).toBe('/i/calendar')
    expect(scrubUrl('/s/book?next=%2Fs')).toBe('/s/book')
  })
  it('drops the auth tokens Supabase puts in the hash', () => {
    expect(scrubUrl('https://app.example/auth#access_token=eyJhbGciOi.xx.yy&refresh_token=r')).toBe('/auth')
  })
  it('hides secrets that live in the path and record ids', () => {
    expect(scrubUrl('/join/demo-invite-yael-token')).toBe('/join/:token')
    expect(scrubUrl('/school/S3CR3T?x=1')).toBe('/school/:token')
    expect(scrubUrl('/i/students/0b7c2a8e-1f3d-4c5b-9a6e-7d8f9e0a1b2c')).toBe('/i/students/:id')
  })
  it('copes with empty and odd input', () => {
    expect(scrubUrl(null)).toBe('')
    expect(scrubUrl('')).toBe('')
    expect(scrubUrl('not a url?q=1')).toBe('/not%20a%20url')
  })
})

describe('scrubText', () => {
  it('strips query strings and hashes from URLs inside a stack, keeping line and column', () => {
    const stack = 'TypeError: x\n    at f (http://localhost:5173/src/App.vue?t=1732700000000:12:5)\n    at g (https://a.b/assets/index.js#frag:1:200)'
    const out = scrubText(stack, 8000)
    expect(out).toContain('http://localhost:5173/src/App.vue:12:5')
    expect(out).toContain('https://a.b/assets/index.js:1:200')
    expect(out).not.toContain('t=1732700000000')
  })
  it('blanks emails, phone and ID numbers, and tokens', () => {
    const out = scrubText('no user dana@hege.test phone 052-123-4567 or +972501234567 id 123456782 jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig Bearer abcdefghijkl')
    expect(out).not.toMatch(/dana@hege\.test|1234567|501234567|123456782|eyJhbGci|abcdefghijkl/)
    expect(out).toContain('[email]')
    expect(out).toContain('[number]')
    expect(out).toContain('[token]')
  })
  it('leaves short numbers such as line:column alone', () => {
    expect(scrubText('at main.ts:120:33')).toBe('at main.ts:120:33')
  })
  it('cuts to the limit', () => {
    expect(scrubText('x'.repeat(5000)).length).toBe(2000)
  })
})

describe('buildReport', () => {
  it('describes errors, strings and odd objects', () => {
    const r = buildReport(new TypeError('boom'), { url: '/i?x=1', context: 'vue: render', appVersion: '0.1.0', userAgent: 'UA' })
    expect(r.message).toBe('TypeError: boom [vue: render]')
    expect(r.url).toBe('/i')
    expect(r.stack).toBeTypeOf('string')
    expect(r.app_version).toBe('0.1.0')
    expect(buildReport('plain', { url: '/' }).message).toBe('plain')
    expect(buildReport({ message: 'obj' }, { url: '/' }).message).toBe('obj')
    expect(buildReport(undefined, { url: '/' }).message).toBe('undefined')
  })
})

describe('noise and fingerprints', () => {
  it('ignores cross-origin "Script error." and resize-observer chatter', () => {
    expect(isNoise('Script error.', null)).toBe(true)
    expect(isNoise('ResizeObserver loop completed with undelivered notifications.', null)).toBe(true)
    expect(isNoise('TypeError: x is undefined', 'at f (a.js:1:2)')).toBe(false)
  })
  it('the same message from the same place is the same error', () => {
    const a = fingerprint('TypeError: x', 'TypeError: x\n    at f (a.js:1:2)\n    at g (b.js:3:4)')
    const b = fingerprint('TypeError: x', 'TypeError: x\n    at f (a.js:1:2)\n    at h (c.js:9:9)')
    const c = fingerprint('TypeError: x', 'TypeError: x\n    at k (z.js:5:5)')
    expect(a).toBe(b)
    expect(a).not.toBe(c)
  })
})

describe('createReporter', () => {
  const make = (over: Partial<Parameters<typeof createReporter>[0]> = {}) => {
    const sent: Array<ErrorReport & { profile_id: string }> = []
    const reporter = createReporter({
      userId: () => 'u1',
      send: async (row) => { sent.push(row) },
      url: () => '/i/students/0b7c2a8e-1f3d-4c5b-9a6e-7d8f9e0a1b2c?tab=money',
      appVersion: '0.1.0',
      userAgent: () => 'UA',
      ...over,
    })
    return { reporter, sent }
  }

  it('sends a scrubbed row for the signed-in user', async () => {
    const { reporter, sent } = make()
    expect(await reporter.report(new Error('failed for dana@hege.test'))).toBe(true)
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ profile_id: 'u1', url: '/i/students/:id', message: 'Error: failed for [email]', app_version: '0.1.0', user_agent: 'UA' })
  })
  it('sends each distinct error once per session', async () => {
    const { reporter, sent } = make()
    // The same throw site hit three times, then a different error.
    const boom = (m: string) => new Error(m)
    const e = boom('same')
    await reporter.report(e)
    await reporter.report(e)
    await reporter.report(boom('same'))
    await reporter.report(boom('other'))
    expect(sent.map((r) => r.message)).toEqual(['Error: same', 'Error: other'])
  })
  it('stops after the per-session cap', async () => {
    const { reporter, sent } = make()
    for (let i = 0; i < MAX_REPORTS + 10; i++) await reporter.report(`error ${'abcdefghijklmnopqrstuvwxyz'[i % 26]}${i}`)
    expect(sent).toHaveLength(MAX_REPORTS)
  })
  it('sends nothing for a visitor', async () => {
    const { reporter, sent } = make({ userId: async () => null })
    expect(await reporter.report(new Error('x'))).toBe(false)
    expect(sent).toHaveLength(0)
  })
  it('never throws, even when sending or the session lookup fails', async () => {
    const failing = make({ send: async () => { throw new Error('network') } })
    await expect(failing.reporter.report(new Error('a'))).resolves.toBe(false)
    const broken = make({ userId: () => { throw new Error('no session') } })
    await expect(broken.reporter.report(new Error('b'))).resolves.toBe(false)
    const badUrl = make({ url: () => { throw new Error('no location') } })
    await expect(badUrl.reporter.report(new Error('c'))).resolves.toBe(false)
  })
  it('skips noise', async () => {
    const send = vi.fn(async () => {})
    const { reporter } = make({ send })
    await reporter.report('Script error.')
    expect(send).not.toHaveBeenCalled()
  })
})
