import { describe, expect, it } from 'vitest'
import { ageOn, balanceLabel, daysUntil, formatPlate, isValidIsraeliId, normalizeIsraeliId, toCsv } from '@/lib/domain'
import { docState, worstDoc } from '@/lib/vehicleDocs'
import type { Vehicle } from '@/lib/supabase'

describe('Israeli ID numbers', () => {
  it('accepts numbers with a correct check digit', () => {
    expect(isValidIsraeliId('123456782')).toBe(true)
    expect(isValidIsraeliId('234567899')).toBe(true)
    expect(isValidIsraeliId('12345-6782')).toBe(true)
  })
  it('rejects a wrong check digit and junk', () => {
    expect(isValidIsraeliId('123456789')).toBe(false)
    expect(isValidIsraeliId('1234')).toBe(false)
    expect(isValidIsraeliId('abc')).toBe(false)
  })
  it('pads short numbers to nine digits', () => {
    expect(normalizeIsraeliId('1234567')).toBe('001234567')
  })
})

describe('plates and dates', () => {
  it('formats seven and eight digit plates', () => {
    expect(formatPlate('12345678')).toBe('123-45-678')
    expect(formatPlate('1234567')).toBe('12-345-67')
    expect(formatPlate(null)).toBe('')
  })
  it('counts days to a date and age on a day', () => {
    expect(daysUntil('2026-12-08', '2026-11-26')).toBe(12)
    expect(daysUntil('2026-11-20', '2026-11-26')).toBe(-6)
    expect(daysUntil(null, '2026-11-26')).toBeNull()
    expect(ageOn('2009-05-19', '2026-11-26')).toBe(17)
    expect(ageOn('2009-11-27', '2026-11-26')).toBe(16)
  })
})

describe('money', () => {
  it('names a balance by its sign', () => {
    expect(balanceLabel(-360).tone).toBe('debt')
    expect(balanceLabel(-360).text).toContain('חוב')
    expect(balanceLabel(610).tone).toBe('credit')
    expect(balanceLabel(0)).toEqual({ text: 'מאוזן', tone: 'even' })
  })
})

describe('CSV export', () => {
  it('opens in Excel in Hebrew: BOM, CRLF, quoted commas', () => {
    const csv = toCsv(['שם', 'הערה'], [['נועה', 'חניה, טובה'], ['עומר', 'אמר "כן"'], ['יעל', null]])
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv).toContain('שם,הערה\r\n')
    expect(csv).toContain('נועה,"חניה, טובה"\r\n')
    expect(csv).toContain('עומר,"אמר ""כן"""\r\n')
    expect(csv.endsWith('יעל,\r\n')).toBe(true)
  })
})

describe('vehicle papers', () => {
  const vehicle = { annual_test_until: '2027-04-15', insurance_until: '2026-12-08', licence_until: '2026-11-20' } as Vehicle
  it('grades each paper by how soon it runs out', () => {
    const tones = Object.fromEntries(docState(vehicle, '2026-11-26').map((d) => [d.key, d.tone]))
    expect(tones).toEqual({ annual_test_until: 'ok', insurance_until: 'soon', licence_until: 'expired' })
  })
  it('surfaces the most urgent one first', () => {
    expect(worstDoc(vehicle, '2026-11-26')?.key).toBe('licence_until')
    expect(worstDoc({ ...vehicle, licence_until: '2027-01-30' } as Vehicle, '2026-11-26')?.key).toBe('insurance_until')
    expect(worstDoc({ annual_test_until: null, insurance_until: null, licence_until: null } as Vehicle, '2026-11-26')).toBeNull()
  })
})

describe('ministry ages', async () => {
  const { formatMinistryAge } = await import('@/lib/govdata')
  it('reads years.months, the way the ministry writes them', () => {
    expect(formatMinistryAge(16.9)).toBe('16 ו־9 חודשים')
    expect(formatMinistryAge('17.0')).toBe('17')
    expect(formatMinistryAge(null)).toBe('')
  })
})
