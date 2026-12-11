// A notification is stored as `kind` + `params`, so each language words it itself.
// Rows from before params existed carry only a Hebrew title/body: those are shown as stored.
import { t } from '@/i18n'
import { formatDayLong, formatTime } from './time'
import type { AppNotification } from './supabase'
import type { SignRequest } from './platform'
import { CATEGORY_NAMES } from './domain'

export const LESSON_KINDS = ['lesson_booked', 'lesson_cancelled', 'lesson_moved', 'test_result', 'lesson_summary'] as const
type LessonKind = (typeof LESSON_KINDS)[number]
const isLessonKind = (k: string): k is LessonKind => (LESSON_KINDS as readonly string[]).includes(k)

type Params = { to_student?: boolean; student_name?: string; starts_at?: string; result?: string | null; title?: string; preview?: string; category?: string; by_school?: boolean }
const paramsOf = (n: Pick<AppNotification, 'params'>): Params =>
  n.params && typeof n.params === 'object' && !Array.isArray(n.params) ? (n.params as Params) : {}

/** "יום שלישי, 18 בנובמבר בשעה 14:30", in the current language. */
export const lessonWhen = (iso: string) => t('notifications.when', { day: formatDayLong(iso), time: formatTime(iso) })

/** Title and body in the current language, or the stored text when the row has no params. */
export function renderNotification(n: Pick<AppNotification, 'kind' | 'params' | 'title' | 'body'>): { title: string; body: string } {
  const p = paramsOf(n)
  const stored = { title: n.title, body: n.body ?? '' }
  if (isLessonKind(n.kind)) {
    if (typeof p.to_student !== 'boolean' || !p.starts_at) return stored
    const name = p.student_name ?? ''
    let title: string
    if (n.kind === 'test_result') title = t(p.result === 'pass' ? 'notifications.kinds.test_result.pass' : 'notifications.kinds.test_result.other')
    else if (n.kind === 'lesson_summary') title = t('notifications.kinds.lesson_summary')
    // The school owner booked, moved or cancelled in an employee's diary: the employee hears who did it.
    else if (!p.to_student && p.by_school) title = t(`notifications.kinds.${n.kind}.bySchool`, { name })
    else title = p.to_student ? t(`notifications.kinds.${n.kind}.student`) : t(`notifications.kinds.${n.kind}.instructor`, { name })
    return { title, body: lessonWhen(p.starts_at) }
  }
  if (n.kind === 'sign_request' && p.title) return { title: t('notifications.kinds.sign_request'), body: p.title }
  if (n.kind === 'document_signed' && p.title && p.student_name) {
    return { title: t('notifications.kinds.document_signed.title', { name: p.student_name, title: p.title }), body: t('notifications.kinds.document_signed.body') }
  }
  if (n.kind === 'message' && typeof p.to_student === 'boolean') {
    const title = p.to_student ? t('notifications.kinds.message.student') : t('notifications.kinds.message.instructor', { name: p.student_name ?? '' })
    return { title, body: p.preview ?? stored.body }
  }
  if (n.kind === 'join_request' && p.student_name) {
    const category = p.category ? `${p.category === 'CE' ? 'C+E' : p.category} · ${CATEGORY_NAMES[p.category] ?? ''}`.replace(/ · $/, '') : ''
    return { title: t('notifications.kinds.join_request.title', { name: p.student_name }), body: category ? t('notifications.kinds.join_request.body', { category }) : '' }
  }
  if (n.kind === 'permissions_changed') return { title: t('notifications.kinds.permissions_changed'), body: '' }
  if (n.kind === 'slot_opened' && p.starts_at) return { title: t('notifications.kinds.slot_opened'), body: lessonWhen(p.starts_at) }
  return stored
}

/**
 * Where tapping a notification goes. A sign request opens its signing screen when the matching
 * request can be found among the student's open ones, otherwise the documents list.
 */
export function notificationLink(
  n: Pick<AppNotification, 'kind' | 'params' | 'student_id' | 'created_at'>,
  role: 'instructor' | 'student' | null,
  signRequests: readonly SignRequest[] = [],
): string {
  const home = role === 'instructor' ? '/i' : role === 'student' ? '/s' : '/'
  if (n.kind === 'sign_request') {
    if (role !== 'student') return home
    const title = paramsOf(n).title
    const req = findSignRequest(signRequests, title, n.created_at)
    return req ? `/s/sign/${req.id}` : '/s/documents'
  }
  if (n.kind === 'document_signed') return role === 'instructor' && n.student_id ? `/i/students/${n.student_id}?tab=docs` : home
  if (n.kind === 'join_request') return role === 'instructor' ? '/i/students' : home
  if (n.kind === 'permissions_changed') return '/i/settings'
  if (n.kind === 'slot_opened') return paramsOf(n).starts_at ? `/s/book?at=${encodeURIComponent(paramsOf(n).starts_at!)}` : '/s/book'
  if (n.kind === 'message') return role === 'instructor' ? (n.student_id ? `/i/students/${n.student_id}?tab=messages` : '/i/students') : role === 'student' ? '/s/messages' : home
  if (role === 'instructor') return n.student_id ? `/i/students/${n.student_id}?tab=lessons` : '/i/calendar'
  if (role === 'student') return n.kind === 'test_result' ? '/s/progress' : '/s/lessons'
  return home
}

/** The request this notification announced: same title, created closest to (and not after) it. */
function findSignRequest(list: readonly SignRequest[], title: string | undefined, at: string): SignRequest | undefined {
  if (!title) return undefined
  const when = new Date(at).getTime() + 60_000
  return list
    .filter((r) => r.title === title && new Date(r.created_at).getTime() <= when)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
}
