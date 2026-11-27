import { describe, expect, it } from 'vitest'
import { formatIsraeliPhone, normalizeIsraeliPhone, whatsappHref } from '@/lib/phone'

describe('Israeli phone numbers', () => {
  it('normalises the ways people type a mobile number', () => {
    expect(normalizeIsraeliPhone('052-123-4567')).toBe('+972521234567')
    expect(normalizeIsraeliPhone('0521234567')).toBe('+972521234567')
    expect(normalizeIsraeliPhone('+972 52 123 4567')).toBe('+972521234567')
    expect(normalizeIsraeliPhone('972521234567')).toBe('+972521234567')
    expect(normalizeIsraeliPhone('03-1234567')).toBe('+97231234567')
  })

  it('rejects garbage', () => {
    expect(normalizeIsraeliPhone('123')).toBeNull()
    expect(normalizeIsraeliPhone('abc')).toBeNull()
    expect(normalizeIsraeliPhone('05212345678901')).toBeNull()
  })

  it('formats for display', () => {
    expect(formatIsraeliPhone('+972521234567')).toBe('052-123-4567')
    expect(formatIsraeliPhone('+97231234567')).toBe('03-123-4567')
    expect(formatIsraeliPhone(null)).toBe('')
  })

  it('builds a WhatsApp link with prefilled text', () => {
    expect(whatsappHref('+972521234567', 'היי')).toBe('https://wa.me/972521234567?text=%D7%94%D7%99%D7%99')
  })
})
