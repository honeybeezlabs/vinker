// The words and small rules of a driving school, in one place.

import { labels, locale, t } from '@/i18n'

export type LessonKind = 'lesson' | 'double' | 'test_prep' | 'internal_test' | 'test'
/** Label tables read their words from the current language (src/i18n/<locale>/domain.json). */
export const LESSON_KINDS = labels('domain.lessonKinds', ['lesson', 'double', 'test_prep', 'internal_test', 'test'] as const) as Record<LessonKind, string>
/** Kinds a student may book on their own. */
export const STUDENT_KINDS: LessonKind[] = ['lesson', 'double']

/** Every licence class an instructor may teach. */
export const CATEGORY_KEYS = ['B', 'A2', 'A1', 'A', 'C1', 'C', 'CE', 'D', 'D1', 'D2', 'D3', '1'] as const
export const LICENCE_CATEGORIES = labels('domain.categories', CATEGORY_KEYS)
/** "A2" → "אופנוע · עד 14.6 כ״ס"-style short name without the code. */
export const CATEGORY_NAMES = labels('domain.categoryNames', CATEGORY_KEYS)
export const isMotorcycle = (category: string) => category.startsWith('A')

/** Vehicle-type track a class belongs to (curriculum, theory bank, illustrations). */
export type Track = 'car' | 'moto' | 'heavy' | 'bus' | 'tractor'
export function licenceTrack(category: string): Track {
  if (['A', 'A1', 'A2'].includes(category)) return 'moto'
  if (['C1', 'C', 'CE'].includes(category)) return 'heavy'
  if (['D', 'D1', 'D2', 'D3'].includes(category)) return 'bus'
  if (category === '1') return 'tractor'
  return 'car'
}
/** The theory bank tags questions by A, B, C1, C, D, 1. */
export function theoryTag(category: string): string {
  if (['A', 'A1', 'A2'].includes(category)) return 'A'
  if (['C', 'CE'].includes(category)) return 'C'
  if (['D', 'D1', 'D2', 'D3'].includes(category)) return 'D'
  return category
}
/** The usual grade ladder, for "move on to the next class". */
export const NEXT_CATEGORY: Record<string, string[]> = {
  A2: ['A1'], A1: ['A'], B: ['C1', 'A2', 'D1', 'D3'], C1: ['C', 'D'], C: ['CE', 'D'], CE: ['D'],
}

export const TRANSMISSIONS = labels('domain.transmissions', ['automatic', 'manual'] as const)

export const VEHICLE_KINDS = labels('domain.vehicleKinds', ['car', 'motorcycle', 'truck', 'bus', 'tractor', 'other'] as const)
/** The vehicle kind a class is usually taught on. */
export const KIND_FOR_TRACK: Record<Track, string> = { car: 'car', moto: 'motorcycle', heavy: 'truck', bus: 'bus', tractor: 'tractor' }

export const STUDENT_STATUS = labels('domain.studentStatus', ['active', 'paused', 'passed', 'left'] as const)

export const SKILL_LEVELS = labels('domain.skillLevels', ['0', '1', '2', '3'] as const) as unknown as Record<number, string>

export type RequirementKey = 'form' | 'eye' | 'theory' | 'lessons' | 'internal' | 'fee' | 'grade'
const REQ_COLUMNS: Partial<Record<RequirementKey, 'green_form_at' | 'eye_test_at' | 'theory_passed_at' | 'test_fee_paid_at'>> = {
  form: 'green_form_at', eye: 'eye_test_at', theory: 'theory_passed_at', fee: 'test_fee_paid_at',
}
const REQ_KEYS: RequirementKey[] = ['form', 'eye', 'theory', 'lessons', 'internal', 'fee', 'grade']
export const REQUIREMENTS = Object.fromEntries(REQ_KEYS.map((k) => [k, {
  get title() { return t(`domain.requirements.${k}.title`) },
  get hint() { return t(`domain.requirements.${k}.hint`) },
  column: REQ_COLUMNS[k],
}])) as Record<RequirementKey, { readonly title: string; readonly hint: string; column?: 'green_form_at' | 'eye_test_at' | 'theory_passed_at' | 'test_fee_paid_at' }>

export const PAYMENT_METHODS = labels('domain.paymentMethods', ['cash', 'bit', 'paybox', 'transfer', 'card', 'check', 'other'] as const)

export const TRANSACTION_KINDS = labels('domain.transactionKinds', ['payment', 'charge', 'discount'] as const)

// Arabic keeps Western digits (as Israeli Arabic speakers read prices); Russian puts ₪ after.
const NUMBER_LOCALE = { he: 'he-IL', ar: 'ar-IL-u-nu-latn', ru: 'ru-RU' } as const
const fmtCache = new Map<string, Intl.NumberFormat>()
function moneyFormat(exact: boolean) {
  const k = `${locale.value}:${exact}`
  let f = fmtCache.get(k)
  if (!f) {
    f = new Intl.NumberFormat(NUMBER_LOCALE[locale.value], { style: 'currency', currency: 'ILS', minimumFractionDigits: 0, maximumFractionDigits: exact ? 2 : 0 })
    fmtCache.set(k, f)
  }
  return f
}
/** "₪1,250" — whole shekels unless the amount has agorot. */
export const formatMoney = (n: number | string | null | undefined) => {
  const v = Number(n ?? 0)
  return moneyFormat(!Number.isInteger(v)).format(v)
}

/** "יתרת זכות ₪510" / "חוב ₪360" / "מאוזן" */
export function balanceLabel(balance: number | string): { text: string; tone: 'credit' | 'debt' | 'even' } {
  const v = Number(balance)
  if (v > 0) return { text: t('domain.balance.credit', { amount: formatMoney(v) }), tone: 'credit' }
  if (v < 0) return { text: t('domain.balance.debt', { amount: formatMoney(-v) }), tone: 'debt' }
  return { text: t('domain.balance.even'), tone: 'even' }
}

/** Israeli ID check digit (Luhn-style over 9 digits, left-padded). */
export function isValidIsraeliId(input: string): boolean {
  const digits = input.replace(/\D/g, '')
  if (digits.length < 5 || digits.length > 9) return false
  const padded = digits.padStart(9, '0')
  let sum = 0
  for (let i = 0; i < 9; i++) {
    const step = Number(padded[i]) * ((i % 2) + 1)
    sum += step > 9 ? step - 9 : step
  }
  return sum % 10 === 0
}
export const normalizeIsraeliId = (input: string) => input.replace(/\D/g, '').padStart(9, '0')

/** "12-345-678" / "12-345-67" for display. */
export function formatPlate(plate: string | null | undefined): string {
  if (!plate) return ''
  if (plate.length === 8) return `${plate.slice(0, 3)}-${plate.slice(3, 5)}-${plate.slice(5)}`
  if (plate.length === 7) return `${plate.slice(0, 2)}-${plate.slice(2, 5)}-${plate.slice(5)}`
  return plate
}

/** Whole days from today to a date key (negative when past). */
export function daysUntil(dateKey: string | null | undefined, today: string): number | null {
  if (!dateKey) return null
  return Math.round((Date.parse(`${dateKey}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
}

/** Age in whole years on a given day. */
export function ageOn(birth: string | null | undefined, today: string): number | null {
  if (!birth) return null
  const [by, bm, bd] = birth.split('-').map(Number) as [number, number, number]
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number]
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0)
}

/** Rows → a CSV file Excel opens correctly in Hebrew (BOM + CRLF). */
export function toCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const cell = (v: string | number | null | undefined) => {
    const s = v == null ? '' : String(v)
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '﻿' + [headers, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

export function downloadText(filename: string, text: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
