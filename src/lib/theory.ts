// Theory practice on the Ministry of Transport's official question bank: the mock-exam figures,
// picking a round, the student's numbers (streak, expected score, verdict), and the offline parts
// (the bank kept in Cache Storage, finished rounds queued until the network is back).
import { listTheoryAttempts, saveTheoryAttempt, theoryBank, type TheoryAttempt, type TheoryQuestion } from './platform'
import { addDaysKey, dateKey } from './time'
import type { Locale } from '@/i18n'

// ---- the mock exam ---------------------------------------------------------
// Widely cited figures for the computerised theory test (30 questions, 26 correct to pass, i.e. up
// to 4 mistakes, 40 minutes). NOT verified against a primary source here: to be confirmed with the
// instructor before relying on them. The screen calls the mock "מבחן לדוגמה", never the real test.
export const EXAM_QUESTIONS = 30
export const EXAM_PASS_MARK = 26
export const EXAM_MINUTES = 40
/** Practice round lengths offered. */
export const PRACTICE_SIZES = [10, 20] as const

// ---- topics ----------------------------------------------------------------
// The bank names its four topics in each language; a stable key keeps the filter across languages.
export const TOPIC_KEYS = ['rules', 'safety', 'signs', 'vehicle'] as const
export type TopicKey = (typeof TOPIC_KEYS)[number] | 'other'
const TOPIC_NAMES: Record<string, TopicKey> = {
  'חוקי התנועה': 'rules', 'בטיחות': 'safety', 'תמרורים': 'signs', 'הכרת הרכב': 'vehicle',
  'قوانين المرور': 'rules', 'السلامة على الطرق': 'safety', 'إشارات المرور': 'signs', 'معرفة المركبة': 'vehicle',
  'Правила': 'rules', 'Безопасность': 'safety', 'Знаки и Разметка': 'signs', 'Элементы Конструкции T.C': 'vehicle',
}
export const topicKey = (topic: string | null | undefined): TopicKey => (topic && TOPIC_NAMES[topic.trim()]) || 'other'

// ---- the bank --------------------------------------------------------------

const CACHE = 'hege-theory-v1'
const persisted = new Set<Locale>()
const hasCaches = () => typeof caches !== 'undefined'

async function persist(l: Locale, questions: TheoryQuestion[]) {
  if (persisted.has(l) || !hasCaches()) return
  persisted.add(l)
  try {
    const cache = await caches.open(CACHE)
    await cache.put(`/theory/${l}.json`, new Response(JSON.stringify({ questions }), { headers: { 'content-type': 'application/json' } }))
  } catch { persisted.delete(l) }
}
async function fromCache(l: Locale): Promise<TheoryQuestion[] | null> {
  if (!hasCaches()) return null
  try {
    const hit = await (await caches.open(CACHE)).match(`/theory/${l}.json`)
    if (!hit) return null
    const body = (await hit.json()) as { questions?: TheoryQuestion[] }
    return Array.isArray(body.questions) && body.questions.length ? body.questions : null
  } catch { return null }
}

/** The bank for a language; once loaded it is kept on the device, so later visits work offline. */
export async function loadBank(l: Locale): Promise<TheoryQuestion[]> {
  try {
    const questions = await theoryBank(l)
    if (!Array.isArray(questions) || !questions.length) throw new Error('hege:not_found')
    void persist(l, questions)
    return questions
  } catch (e) {
    const cached = await fromCache(l)
    if (cached) return cached
    throw e
  }
}

/** A question we can show: at least two answers and a correct index among them. */
export const usable = (q: TheoryQuestion) =>
  !!q.q?.trim() && Array.isArray(q.a) && q.a.length >= 2 && Number.isInteger(q.c) && q.c >= 0 && q.c < q.a.length

/** Questions for a licence tag (theoryTag()), optionally one topic. */
export function questionsFor(bank: TheoryQuestion[], tag: string, topic: TopicKey | 'all' = 'all'): TheoryQuestion[] {
  return bank.filter((q) => usable(q) && q.cats.includes(tag) && (topic === 'all' || topicKey(q.topic) === topic))
}

/** `n` distinct questions at random (all of them when the pool is smaller). */
export function pickRound<T>(pool: T[], n: number, rng: () => number = Math.random): T[] {
  const a = pool.slice()
  const k = Math.min(n, a.length)
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(rng() * (a.length - i))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a.slice(0, k)
}

/**
 * A safe image URL for a question, or null. Some rows carry junk ("x") or plain-http links that an
 * https page cannot load; for those the Hebrew bank's https copy of the same question is used.
 */
export function imageUrl(q: Pick<TheoryQuestion, 'id' | 'img'>, fallback?: Map<number, string | null> | null): string | null {
  const secure = (u: string | null | undefined): u is string => typeof u === 'string' && /^https:\/\/\S+$/.test(u)
  if (secure(q.img)) return q.img
  if (typeof q.img === 'string' && /^http:\/\//.test(q.img)) {
    const alt = fallback?.get(q.id)
    return secure(alt) ? alt : null
  }
  return null
}

// ---- the student's numbers -------------------------------------------------

export type AttemptLike = Pick<TheoryAttempt, 'total' | 'correct' | 'exam' | 'created_at' | 'category'> & { seconds?: number | null }

const newestFirst = <T extends AttemptLike>(list: T[]) => list.slice().sort((a, b) => b.created_at.localeCompare(a.created_at))
export const isMock = (a: AttemptLike) => a.exam && a.total === EXAM_QUESTIONS
export const passedMock = (a: AttemptLike) => isMock(a) && a.correct >= EXAM_PASS_MARK

/** Days in a row (Israel time) with at least one round, counting back from today, or from yesterday when today is still open. */
export function streakDays(list: AttemptLike[], now = new Date()): number {
  const days = new Set(list.map((a) => dateKey(a.created_at)))
  let k = dateKey(now)
  if (!days.has(k)) k = addDaysKey(k, -1)
  let n = 0
  while (days.has(k)) { n++; k = addDaysKey(k, -1) }
  return n
}

/** Expected mock-exam score (of EXAM_QUESTIONS) from the last few rounds, or null with no rounds. */
export function expectedScore(list: AttemptLike[], rounds = 5): number | null {
  const recent = newestFirst(list).slice(0, rounds)
  const total = recent.reduce((n, a) => n + a.total, 0)
  if (!total) return null
  return Math.round((recent.reduce((n, a) => n + a.correct, 0) / total) * EXAM_QUESTIONS)
}

/** The best mock exam: most correct, the latest on a tie. */
export function bestMock<T extends AttemptLike>(list: T[]): T | null {
  return newestFirst(list).filter(isMock).reduce<T | null>((best, a) => (!best || a.correct > best.correct ? a : best), null)
}

export type TheoryVerdict = 'none' | 'practiceOnly' | 'notYet' | 'close' | 'ready'
/** none: no rounds · practiceOnly: no mock yet · notYet: last mock below the mark · close: last mock passed · ready: last two passed. */
export function theoryVerdict(list: AttemptLike[]): TheoryVerdict {
  if (!list.length) return 'none'
  const mocks = newestFirst(list).filter(isMock)
  if (!mocks.length) return 'practiceOnly'
  if (!passedMock(mocks[0]!)) return 'notYet'
  return mocks.length >= 2 && passedMock(mocks[1]!) ? 'ready' : 'close'
}

// ---- saving, also offline --------------------------------------------------

export type NewAttempt = { category: string; total: number; correct: number; exam: boolean; seconds: number | null }
export type PendingAttempt = NewAttempt & { created_at: string; pending: true }
const pendingKey = (studentId: string) => `hege:theory-pending:${studentId}`

/** The cache key screens share for a student's rounds (under "student:" so lesson changes refresh it too). */
export const attemptsKey = (studentId: string) => `student:theory:${studentId}`
export const fetchAttempts = (studentId: string) => listTheoryAttempts(studentId, 60)

export function pendingAttempts(studentId: string): PendingAttempt[] {
  try {
    const raw = JSON.parse(localStorage.getItem(pendingKey(studentId)) ?? '[]') as unknown
    return Array.isArray(raw) ? (raw as PendingAttempt[]) : []
  } catch { return [] }
}
function writePending(studentId: string, list: PendingAttempt[]) {
  try {
    if (list.length) localStorage.setItem(pendingKey(studentId), JSON.stringify(list.slice(-50)))
    else localStorage.removeItem(pendingKey(studentId))
  } catch { /* private mode: nothing to keep */ }
}
const looksOffline = (e: unknown) =>
  (typeof navigator !== 'undefined' && navigator.onLine === false) ||
  /failed to fetch|network|load failed|fetch/i.test(e instanceof Error ? e.message : String(e))

/** Save a finished round; without a network it waits on the device and goes up with flushPending(). */
export async function recordAttempt(studentId: string, a: NewAttempt): Promise<'saved' | 'queued'> {
  try {
    await saveTheoryAttempt(studentId, a)
    return 'saved'
  } catch (e) {
    if (!looksOffline(e)) throw e
    writePending(studentId, [...pendingAttempts(studentId), { ...a, created_at: new Date().toISOString(), pending: true }])
    return 'queued'
  }
}

/** Send rounds finished offline. Returns how many went up. */
export async function flushPending(studentId: string): Promise<number> {
  const list = pendingAttempts(studentId)
  let sent = 0
  for (const p of list) {
    try {
      await saveTheoryAttempt(studentId, { category: p.category, total: p.total, correct: p.correct, exam: p.exam, seconds: p.seconds })
      sent++
    } catch (e) {
      if (looksOffline(e)) break
      sent++ // the server refused it for good (e.g. a bad row): drop it rather than retry forever
    }
  }
  if (sent) writePending(studentId, list.slice(sent))
  return sent
}
