import { afterEach, describe, expect, it } from 'vitest'
import { setLocale } from '@/i18n'
import { addMonthsKey, categoryCode, gradeLadder, ministryAge, pathStatuses, precondition, reducedMinimum, seniorityLabel } from '@/lib/grades'

afterEach(() => setLocale('he'))
const today = '2026-11-26'

describe('licence grades', () => {
  it('adds months to a date key, clamping the day', () => {
    expect(addMonthsKey('2025-11-26', 12)).toBe('2026-11-26')
    expect(addMonthsKey('2024-01-31', 1)).toBe('2024-02-29')
    expect(addMonthsKey('2023-11-30', 36)).toBe('2026-11-30')
  })
  it('an A2 holder learning A1 gets 8 lessons', () => {
    const paths = [{ held: 'A2', min_lessons: 8, required: false, months: null }]
    expect(reducedMinimum(paths, [{ category: 'A2', obtained_on: '2026-01-10' }], today)).toBe(8)
    expect(reducedMinimum(paths, [], today)).toBeNull()
  })
  it('seniority waits until the date and says when', () => {
    const paths = [{ held: 'B', min_lessons: 0, required: false, months: 36 }]
    const [p] = pathStatuses(paths, [{ category: 'B', obtained_on: '2024-03-01' }], today)
    expect(p!.state).toBe('waiting')
    expect(p!.metOn).toBe('2027-03-01')
    expect(reducedMinimum(paths, [{ category: 'B', obtained_on: '2023-03-01' }], today)).toBe(0)
  })
  it('a precondition is met by any one option', () => {
    const paths = [
      { held: 'B', min_lessons: 40, required: true, months: 24 },
      { held: 'C', min_lessons: null, required: true, months: 24 },
      { held: 'C1', min_lessons: 30, required: false, months: null },
    ]
    const none = precondition(paths, [], today)!
    expect(none.met).toBe(false)
    expect(none.options).toHaveLength(2)
    const soon = precondition(paths, [{ category: 'B', obtained_on: '2025-06-01' }], today)!
    expect(soon.met).toBe(false)
    expect(soon.metOn).toBe('2027-06-01')
    expect(precondition(paths, [{ category: 'C', obtained_on: '2020-01-01' }], today)!.met).toBe(true)
    expect(precondition([{ held: 'A2', min_lessons: 8, required: false, months: null }], [], today)).toBeNull()
  })
  it('builds the ladder with done, current and next steps', () => {
    const { steps, next } = gradeLadder('A1', [{ category: 'A2', obtained_on: '2025-01-01' }], false)
    expect(steps.map((s) => `${s.category}:${s.state}`)).toEqual(['A2:done', 'A1:current', 'A:next'])
    expect(next).toEqual([])
    const car = gradeLadder('B', [], true)
    expect(car.steps).toEqual([{ category: 'B', state: 'done' }])
    expect(car.next).toContain('C1')
    expect(gradeLadder('D1', [{ category: 'C1', obtained_on: '2020-01-01' }], false).steps.map((s) => s.category)).toEqual(['B', 'C1', 'D1'])
  })
  it('speaks the language', () => {
    expect(categoryCode('CE')).toBe('C+E')
    expect(seniorityLabel(24)).toBe('שנתיים')
    expect(ministryAge(16.9)).toBe('16 ו־9 חודשים')
    setLocale('ru')
    expect(seniorityLabel(36)).toBe('3 года')
    expect(seniorityLabel(12)).toBe('1 год')
    setLocale('ar')
    expect(seniorityLabel(24)).toBe('سنتان')
  })
})
