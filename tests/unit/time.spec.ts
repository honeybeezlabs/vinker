import { describe, expect, it } from 'vitest'
import { addDaysKey, dateKey, formatDayLong, formatTime, greeting, israelDateTime, relativeDayLabel, weekKeys, weekdayOf, timeRange } from '@/lib/time'

describe('Israel time helpers', () => {
  it('formats an instant in Asia/Jerusalem regardless of host zone', () => {
    // 2026-11-17T07:00Z is 09:00 in Israel (UTC+2 in winter)
    expect(formatTime('2026-11-17T07:00:00Z')).toBe('09:00')
    expect(dateKey('2026-11-17T22:30:00Z')).toBe('2026-11-18')
  })

  it('builds an instant from an Israel date and wall-clock time', () => {
    expect(israelDateTime('2026-11-17', '09:00').toISOString()).toBe('2026-11-17T07:00:00.000Z')
    // Summer: UTC+3
    expect(israelDateTime('2026-07-01', '09:00').toISOString()).toBe('2026-07-01T06:00:00.000Z')
  })

  it('speaks Hebrew day names with Sunday first', () => {
    expect(formatDayLong('2026-11-15T10:00:00Z')).toBe('יום ראשון, 15 בנובמבר')
    expect(weekdayOf('2026-11-15T10:00:00Z')).toBe(0)
    expect(weekdayOf('2026-11-21T10:00:00Z')).toBe(6)
  })

  it('returns the Sunday–Saturday week around a day', () => {
    expect(weekKeys('2026-11-18')).toEqual(['2026-11-15', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21'])
    expect(addDaysKey('2026-11-30', 1)).toBe('2026-12-01')
  })

  it('labels days relative to now', () => {
    const now = new Date('2026-11-16T10:00:00Z')
    expect(relativeDayLabel('2026-11-16T15:00:00Z', now)).toBe('היום')
    expect(relativeDayLabel('2026-11-17T06:00:00Z', now)).toBe('מחר')
    expect(relativeDayLabel('2026-11-19T06:00:00Z', now)).toBe('יום חמישי')
    expect(relativeDayLabel('2026-11-30T06:00:00Z', now)).toBe('יום שני, 30 בנובמבר')
  })

  it('greets by Israel hour', () => {
    expect(greeting(new Date('2026-11-16T06:00:00Z'))).toBe('בוקר טוב') // 08:00
    expect(greeting(new Date('2026-11-16T13:00:00Z'))).toBe('צהריים טובים') // 15:00
    expect(greeting(new Date('2026-11-16T17:00:00Z'))).toBe('ערב טוב') // 19:00
  })
})

describe('timeRange', () => {
  it('isolates the range left-to-right so Hebrew text cannot swap the two times', () => {
    expect(timeRange('09:00', '10:40')).toBe('\u206609:00–10:40\u2069')
  })
})
