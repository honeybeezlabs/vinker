import { describe, expect, it } from 'vitest'
import {
  EXAM_PASS_MARK, EXAM_QUESTIONS, bestMock, expectedScore, imageUrl, pickRound, questionsFor, streakDays, theoryVerdict, topicKey, type AttemptLike,
} from '@/lib/theory'
import type { TheoryQuestion } from '@/lib/platform'

const at = (iso: string, correct: number, exam = true, total = exam ? EXAM_QUESTIONS : 10): AttemptLike =>
  ({ created_at: iso, correct, total, exam, category: 'B' })

describe('theory: topics and questions', () => {
  it('maps the bank topic names of all three languages to one key', () => {
    expect(topicKey('תמרורים')).toBe('signs')
    expect(topicKey('إشارات المرور')).toBe('signs')
    expect(topicKey('Знаки и Разметка')).toBe('signs')
    expect(topicKey(null)).toBe('other')
  })
  it('filters by licence tag and topic, and skips broken rows', () => {
    const q = (id: number, cats: string[], topic: string, c = 0): TheoryQuestion => ({ id, q: `q${id}`, a: ['a', 'b', 'c', 'd'], c, img: null, cats, topic })
    const bank = [q(1, ['B'], 'בטיחות'), q(2, ['A'], 'בטיחות'), q(3, ['B', 'A'], 'תמרורים'), q(4, ['B'], 'בטיחות', 9)]
    expect(questionsFor(bank, 'B').map((x) => x.id)).toEqual([1, 3])
    expect(questionsFor(bank, 'A', 'signs').map((x) => x.id)).toEqual([3])
  })
  it('picks distinct questions, never more than the pool', () => {
    const pool = Array.from({ length: 50 }, (_, i) => i)
    const round = pickRound(pool, 30)
    expect(new Set(round).size).toBe(30)
    expect(pickRound([1, 2], 30)).toHaveLength(2)
  })
  it('only hands out https pictures, borrowing the Hebrew copy for http ones', () => {
    expect(imageUrl({ id: 1, img: 'https://www.gov.il/x.jpg' })).toBe('https://www.gov.il/x.jpg')
    expect(imageUrl({ id: 1, img: 'x' })).toBeNull()
    expect(imageUrl({ id: 7, img: 'http://tqpic.mot.gov.il/7.jpg' })).toBeNull()
    expect(imageUrl({ id: 7, img: 'http://tqpic.mot.gov.il/7.jpg' }, new Map([[7, 'https://www.gov.il/7.jpg']]))).toBe('https://www.gov.il/7.jpg')
  })
})

describe('theory: the student numbers', () => {
  const now = new Date('2026-11-26T10:00:00Z')
  it('counts a streak back from today, or from yesterday while today is open', () => {
    expect(streakDays([at('2026-11-26T08:00:00Z', 20), at('2026-11-25T08:00:00Z', 20), at('2026-11-24T08:00:00Z', 20)], now)).toBe(3)
    expect(streakDays([at('2026-11-25T08:00:00Z', 20), at('2026-11-24T08:00:00Z', 20)], now)).toBe(2)
    expect(streakDays([at('2026-11-23T08:00:00Z', 20)], now)).toBe(0)
    expect(streakDays([], now)).toBe(0)
  })
  it('projects the recent accuracy onto a mock exam', () => {
    expect(expectedScore([])).toBeNull()
    expect(expectedScore([at('2026-11-26T08:00:00Z', 8, false, 10), at('2026-11-25T08:00:00Z', 24)])).toBe(24)
  })
  it('gives a verdict from the mock exams', () => {
    expect(theoryVerdict([])).toBe('none')
    expect(theoryVerdict([at('2026-11-26T08:00:00Z', 9, false)])).toBe('practiceOnly')
    expect(theoryVerdict([at('2026-11-26T08:00:00Z', EXAM_PASS_MARK - 1)])).toBe('notYet')
    expect(theoryVerdict([at('2026-11-26T08:00:00Z', EXAM_PASS_MARK), at('2026-11-20T08:00:00Z', 20)])).toBe('close')
    expect(theoryVerdict([at('2026-11-20T08:00:00Z', 28), at('2026-11-26T08:00:00Z', 27)])).toBe('ready')
  })
  it('finds the best mock exam', () => {
    const best = bestMock([at('2026-11-20T08:00:00Z', 24), at('2026-11-26T08:00:00Z', 27), at('2026-11-25T08:00:00Z', 10, false, 10)])
    expect(best?.correct).toBe(27)
  })
})
