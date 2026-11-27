import { describe, expect, it } from 'vitest'
import { lanesFor, parseDayKey, teachingHours, type TeamLesson, type TeamMember } from '@/lib/teamDay'

const me: TeamMember = { instructor_id: 'dana', full_name: 'דנה לוי', role: 'owner', is_me: true }
const avi: TeamMember = { instructor_id: 'avi', full_name: 'אבי גולן', role: 'employee', is_me: false }
const lesson = (id: string, instructor: string, start: string, end: string): TeamLesson => ({
  lesson_id: id, instructor_id: instructor, instructor_name: instructor, student_id: `s-${id}`, student_name: `תלמיד ${id}`,
  starts_at: start, ends_at: end, kind: 'lesson', status: 'scheduled', vehicle_name: null,
})

describe('team day: lanes', () => {
  it('one lane per instructor in the team order, me first, even with no lessons', () => {
    const lanes = lanesFor([me, avi], [])
    expect(lanes.map((l) => l.member.instructor_id)).toEqual(['dana', 'avi'])
    expect(lanes.every((l) => l.lessons.length === 0)).toBe(true)
  })

  it('puts each lesson in its instructor lane, in time order', () => {
    const lanes = lanesFor([me, avi], [
      lesson('b', 'avi', '2026-11-28T12:00:00Z', '2026-11-28T12:40:00Z'),
      lesson('a', 'avi', '2026-11-28T08:00:00Z', '2026-11-28T08:40:00Z'),
      lesson('c', 'dana', '2026-11-28T09:00:00Z', '2026-11-28T09:40:00Z'),
    ])
    expect(lanes[0]!.lessons.map((l) => l.lesson_id)).toEqual(['c'])
    expect(lanes[1]!.lessons.map((l) => l.lesson_id)).toEqual(['a', 'b'])
  })

  it('keeps a lesson of someone no longer on the team list, under their name', () => {
    const lanes = lanesFor([me], [lesson('x', 'gone', '2026-11-28T08:00:00Z', '2026-11-28T08:40:00Z')])
    expect(lanes).toHaveLength(2)
    expect(lanes[1]!.member).toMatchObject({ instructor_id: 'gone', is_me: false })
  })
})

describe('team day: hours', () => {
  it('adds lesson minutes up to hours with one decimal', () => {
    expect(teachingHours([])).toBe(0)
    expect(teachingHours([
      lesson('a', 'avi', '2026-11-28T08:00:00Z', '2026-11-28T08:40:00Z'),
      lesson('b', 'avi', '2026-11-28T09:00:00Z', '2026-11-28T10:20:00Z'),
    ])).toBe(2)
    expect(teachingHours([lesson('a', 'avi', '2026-11-28T08:00:00Z', '2026-11-28T08:45:00Z')])).toBe(0.8)
  })
})

describe('team day: the day in the address', () => {
  it('accepts a real YYYY-MM-DD and nothing else', () => {
    expect(parseDayKey('2026-11-28')).toBe('2026-11-28')
    expect(parseDayKey(['2026-02-01'])).toBe('2026-02-01')
    expect(parseDayKey('2026-02-30')).toBeNull()
    expect(parseDayKey('28.11.2026')).toBeNull()
    expect(parseDayKey(undefined)).toBeNull()
    expect(parseDayKey(42)).toBeNull()
  })
})

describe('notifications: the school acted in an employee diary', async () => {
  const { renderNotification } = await import('@/lib/notifications')
  const base = { title: 'stored', body: 'stored' }
  const params = (p: Record<string, unknown>) => ({ to_student: false, student_name: 'גל שושן', starts_at: '2026-12-01T08:00:00Z', ...p })

  it('says the school booked, moved or cancelled, with the student name', () => {
    expect(renderNotification({ ...base, kind: 'lesson_booked', params: params({ by_school: true }) }).title).toBe('בית הספר קבע שיעור לגל שושן')
    expect(renderNotification({ ...base, kind: 'lesson_moved', params: params({ by_school: true }) }).title).toBe('בית הספר הזיז את השיעור של גל שושן')
    expect(renderNotification({ ...base, kind: 'lesson_cancelled', params: params({ by_school: true }) }).title).toBe('בית הספר ביטל את השיעור של גל שושן')
  })

  it('keeps the usual wording when the student acted, and for the student', () => {
    expect(renderNotification({ ...base, kind: 'lesson_booked', params: params({ by_school: false }) }).title).toBe('גל שושן · שיעור חדש')
    expect(renderNotification({ ...base, kind: 'lesson_booked', params: params({ to_student: true, by_school: true }) }).title).toBe('נקבע לך שיעור')
  })
})
