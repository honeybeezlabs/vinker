import { describe, expect, it } from 'vitest'
import { errorCode, humanError } from '@/lib/errors'

describe('error translation', () => {
  it('maps database codes to Hebrew', () => {
    expect(humanError(new Error('hege:slot_taken'))).toBe('השעה הזו כבר נתפסה. בחרו שעה אחרת.')
    expect(humanError({ message: 'P0001: hege:notice_passed' })).toMatch(/מאוחר מדי/)
    expect(errorCode(new Error('hege:too_soon'))).toBe('too_soon')
  })
  it('maps Supabase auth messages', () => {
    expect(humanError(new Error('Invalid login credentials'))).toBe('האימייל או הסיסמה לא נכונים.')
    expect(humanError(new Error('User already registered'))).toMatch(/כבר קיים חשבון/)
  })
  it('falls back politely', () => {
    expect(humanError(new Error('boom'))).toBe('משהו השתבש. נסו שוב.')
    expect(errorCode('x')).toBeNull()
  })
})
