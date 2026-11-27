import { describe, expect, it } from 'vitest'
import { buildIcs } from '@/lib/ics'

describe('ICS export', () => {
  it('produces a valid single-event calendar with CRLF line endings', () => {
    const ics = buildIcs(
      { uid: 'abc', startsAt: new Date('2026-11-17T07:00:00Z'), endsAt: new Date('2026-11-17T07:40:00Z'), title: 'שיעור נהיגה עם דנה, לוי', description: 'שורה 1\nשורה 2' },
      new Date('2026-11-16T12:00:00Z'),
    )
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(ics).toContain('UID:abc@hege.app')
    expect(ics).toContain('DTSTART:20261117T070000Z')
    expect(ics).toContain('DTEND:20261117T074000Z')
    expect(ics).toContain('DTSTAMP:20261116T120000Z')
    expect(ics).toContain('SUMMARY:שיעור נהיגה עם דנה\\, לוי')
    expect(ics).toContain('DESCRIPTION:שורה 1\\nשורה 2')
    expect(ics).toContain('TRIGGER:-PT1H')
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
  })
})
