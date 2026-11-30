// send-outbox: drains public.outbox, the queue a trigger fills for every in-app notification.
//
// * Claims a batch atomically with claim_outbox (service role), so two runs never send twice.
// * Words each message in the recipient's language from kind + params (rows from before params
//   existed fall back to their stored Hebrew title/body).
// * Push: Web Push with VAPID keys from the env. A subscription the push service reports as gone
//   (404/410) is deleted.
// * SMS: through the SmsProvider in ./sms.ts. None is set up yet, so SMS rows are `skipped`.
// * A passing failure keeps the row queued for the next run (claim_outbox stops after 5 attempts);
//   anything else marks it failed. last_error says why.
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (set by Supabase), VAPID_PUBLIC_KEY,
// VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto: or https: contact), optional APP_URL (public origin,
// used for the link inside an SMS).
// Call it with `Authorization: Bearer <service role key>`, e.g. every minute from pg_cron.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
// @ts-types="npm:@types/web-push@3.6.4"
import webpush from 'npm:web-push@3.6.7'
import { smsProvider } from './sms.ts'

type Locale = 'he' | 'ar' | 'ru'
type OutboxRow = {
  id: string
  profile_id: string
  channel: 'push' | 'sms'
  locale: string
  payload: Payload
  attempts: number
  created_at: string
}
type Params = { to_student?: boolean; student_name?: string; starts_at?: string; result?: string | null; title?: string; preview?: string; category?: string }
type Payload = {
  kind?: string
  title?: string
  body?: string | null
  params?: Params | null
  lesson_id?: string | null
  student_id?: string | null
  phone?: string | null
}
type Outcome = { status: 'sent' | 'failed' | 'skipped' | 'queued'; error?: string }

const BATCH = 50
const MAX_ATTEMPTS = 5
/** A push about a lesson that is a day old only confuses; such rows are skipped, not sent late. */
const PUSH_MAX_AGE_MS = 24 * 60 * 60 * 1000

// ---------------------------------------------------------------- wording

// A server-side copy of src/i18n/*/notifications.json (kinds + when). Keep the two in step.
const COPY: Record<Locale, Record<string, string>> = {
  he: {
    app: 'וינקר',
    when: '{day} בשעה {time}',
    'lesson_booked.student': 'נקבע לך שיעור',
    'lesson_booked.instructor': '{name} · שיעור חדש',
    'lesson_cancelled.student': 'השיעור בוטל',
    'lesson_cancelled.instructor': '{name} · ביטול שיעור',
    'lesson_moved.student': 'השיעור הועבר',
    'lesson_moved.instructor': '{name} · העברת שיעור',
    'lesson_booked.bySchool': 'בית הספר קבע שיעור ל{name}',
    'lesson_cancelled.bySchool': 'בית הספר ביטל את השיעור של {name}',
    'lesson_moved.bySchool': 'בית הספר הזיז את השיעור של {name}',
    'test_result.pass': 'עברת! כל הכבוד',
    'test_result.other': 'תוצאת המבחן עודכנה',
    lesson_summary: 'סיכום שיעור חדש',
    sign_request: 'מסמך לחתימה',
    'document_signed.title': '{name} · {title}',
    'document_signed.body': 'נחתם',
    'message.student': 'הודעה חדשה מהמורה',
    'message.instructor': '{name} · הודעה חדשה',
    'join_request.title': '{name} · בקשת הצטרפות',
    'join_request.body': 'רוצה ללמוד: {category}',
  },
  ar: {
    app: 'وينكر',
    when: '{day} الساعة {time}',
    'lesson_booked.student': 'تم حجز درس لك',
    'lesson_booked.instructor': '{name} · درس جديد',
    'lesson_cancelled.student': 'تم إلغاء الدرس',
    'lesson_cancelled.instructor': '{name} · إلغاء درس',
    'lesson_moved.student': 'تم تغيير موعد الدرس',
    'lesson_moved.instructor': '{name} · تغيير موعد درس',
    'lesson_booked.bySchool': 'المدرسة حجزت درسًا لـ{name}',
    'lesson_cancelled.bySchool': 'المدرسة ألغت درس {name}',
    'lesson_moved.bySchool': 'المدرسة غيّرت موعد درس {name}',
    'test_result.pass': 'نجحت! أحسنت',
    'test_result.other': 'تم تحديث نتيجة الاختبار',
    lesson_summary: 'ملخص درس جديد',
    sign_request: 'مستند ينتظر توقيعك',
    'document_signed.title': '{name} · {title}',
    'document_signed.body': 'تم التوقيع',
    'message.student': 'رسالة جديدة من المدرّب',
    'message.instructor': '{name} · رسالة جديدة',
    'join_request.title': '{name} · طلب انضمام',
    'join_request.body': 'الرخصة المطلوبة: {category}',
  },
  ru: {
    app: 'Винкер',
    when: '{day} в {time}',
    'lesson_booked.student': 'Вам назначен урок',
    'lesson_booked.instructor': '{name} · новый урок',
    'lesson_cancelled.student': 'Урок отменён',
    'lesson_cancelled.instructor': '{name} · урок отменён',
    'lesson_moved.student': 'Урок перенесён',
    'lesson_moved.instructor': '{name} · урок перенесён',
    'lesson_booked.bySchool': 'Автошкола назначила урок: {name}',
    'lesson_cancelled.bySchool': 'Автошкола отменила урок: {name}',
    'lesson_moved.bySchool': 'Автошкола перенесла урок: {name}',
    'test_result.pass': 'Сдано! Поздравляем',
    'test_result.other': 'Результат экзамена обновлён',
    lesson_summary: 'Итоги урока готовы',
    sign_request: 'Документ на подпись',
    'document_signed.title': '{name} · {title}',
    'document_signed.body': 'Подписан',
    'message.student': 'Новое сообщение от инструктора',
    'message.instructor': '{name} · новое сообщение',
    'join_request.title': '{name} · заявка на обучение',
    'join_request.body': 'Хочет учиться: {category}',
  },
}
const LESSON_KINDS = new Set(['lesson_booked', 'lesson_cancelled', 'lesson_moved', 'test_result', 'lesson_summary'])

const asLocale = (l: string): Locale => (l === 'ar' || l === 'ru' ? l : 'he')
const fill = (msg: string, params: Record<string, string>) => msg.replace(/\{(\w+)\}/g, (_, k: string) => params[k] ?? '')
const say = (l: Locale, key: string, params: Record<string, string> = {}) => fill(COPY[l][key] ?? COPY.he[key] ?? key, params)

function lessonWhen(l: Locale, iso: string): string {
  const d = new Date(iso)
  const tz = 'Asia/Jerusalem'
  const day = new Intl.DateTimeFormat(l, { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).format(d)
  const time = new Intl.DateTimeFormat(l, { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', numberingSystem: 'latn' }).format(d)
  return say(l, 'when', { day, time })
}

export function render(locale: string, p: Payload): { title: string; body: string } {
  const l = asLocale(locale)
  const params = p.params ?? {}
  const kind = p.kind ?? ''
  const stored = { title: p.title ?? say(l, 'app'), body: p.body ?? '' }
  if (LESSON_KINDS.has(kind)) {
    if (typeof params.to_student !== 'boolean' || !params.starts_at) return stored
    // The school owner booked, moved or cancelled in an employee's diary: the employee hears who did it.
    if (!params.to_student && (params as Params & { by_school?: boolean }).by_school && kind !== 'test_result' && kind !== 'lesson_summary') {
      return { title: say(l, `${kind}.bySchool`, { name: params.student_name ?? '' }), body: lessonWhen(l, params.starts_at) }
    }
    const title = kind === 'test_result' ? say(l, params.result === 'pass' ? 'test_result.pass' : 'test_result.other')
      : kind === 'lesson_summary' ? say(l, 'lesson_summary')
      : say(l, `${kind}.${params.to_student ? 'student' : 'instructor'}`, { name: params.student_name ?? '' })
    return { title, body: lessonWhen(l, params.starts_at) }
  }
  if (kind === 'sign_request' && params.title) return { title: say(l, 'sign_request'), body: params.title }
  if (kind === 'document_signed' && params.title && params.student_name) {
    return { title: say(l, 'document_signed.title', { name: params.student_name, title: params.title }), body: say(l, 'document_signed.body') }
  }
  if (kind === 'message' && typeof params.to_student === 'boolean') {
    const title = params.to_student ? say(l, 'message.student') : say(l, 'message.instructor', { name: params.student_name ?? '' })
    return { title, body: params.preview ?? p.body ?? '' }
  }
  if (kind === 'join_request' && params.student_name) {
    const category = params.category === 'CE' ? 'C+E' : params.category ?? ''
    return { title: say(l, 'join_request.title', { name: params.student_name }), body: category ? say(l, 'join_request.body', { category }) : '' }
  }
  return stored
}

// ------------------------------------------------------------------ links

type Db = SupabaseClient

/** The app screen a tap opens (same rules as src/lib/notifications.ts). */
async function linkFor(db: Db, p: Payload): Promise<string> {
  const params = p.params ?? {}
  const kind = p.kind ?? ''
  if (kind === 'sign_request') {
    if (p.student_id && params.title) {
      const { data } = await db.from('sign_requests').select('id').eq('student_id', p.student_id).eq('title', params.title)
        .is('signed_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle()
      const id = (data as { id: string } | null)?.id
      if (id) return `/s/sign/${id}`
    }
    return '/s/documents'
  }
  if (kind === 'join_request') return '/i/students'
  if (kind === 'document_signed') return p.student_id ? `/i/students/${p.student_id}?tab=docs` : '/i'
  if (kind === 'message' && typeof params.to_student === 'boolean') {
    if (params.to_student) return '/s/messages'
    return p.student_id ? `/i/students/${p.student_id}?tab=messages` : '/i/students'
  }
  if (LESSON_KINDS.has(kind) && typeof params.to_student === 'boolean') {
    if (params.to_student) return kind === 'test_result' ? '/s/progress' : '/s/lessons'
    return p.student_id ? `/i/students/${p.student_id}?tab=lessons` : '/i/calendar'
  }
  return '/' // the root screen sends each role home
}

// ------------------------------------------------------------------ push

const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY') ?? ''
const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY') ?? ''
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? ''
const pushReady = !!(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT)
if (pushReady) webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 500)
const statusOf = (e: unknown) => (typeof e === 'object' && e && 'statusCode' in e ? Number((e as { statusCode: unknown }).statusCode) : 0)

async function sendPush(db: Db, row: OutboxRow): Promise<Outcome> {
  if (!pushReady) return { status: 'skipped', error: 'push_not_configured' }
  if (Date.now() - new Date(row.created_at).getTime() > PUSH_MAX_AGE_MS) return { status: 'skipped', error: 'expired' }
  const { data: subs, error } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('profile_id', row.profile_id)
  if (error) return { status: 'queued', error: `subscriptions: ${error.message}` }
  if (!subs?.length) return { status: 'skipped', error: 'no_subscription' }

  const { title, body } = render(row.locale, row.payload)
  const message = JSON.stringify({ title, body, url: await linkFor(db, row.payload), lang: asLocale(row.locale), tag: row.id })
  let delivered = 0
  let passing = false
  const errors: string[] = []
  for (const s of subs as Array<{ id: string; endpoint: string; p256dh: string; auth: string }>) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, message, { TTL: 60 * 60 * 12, urgency: 'high' })
      delivered++
    } catch (e) {
      const code = statusOf(e)
      if (code === 404 || code === 410) {
        await db.from('push_subscriptions').delete().eq('id', s.id) // the browser dropped it
      } else {
        // 429 and 5xx are the push service's passing trouble; anything else is the message's.
        if (code === 429 || code >= 500 || code === 0) passing = true
        errors.push(`${code || 'error'}: ${errText(e)}`)
      }
    }
  }
  if (delivered) return { status: 'sent', error: errors.length ? errors.join(' | ').slice(0, 500) : undefined }
  if (!errors.length) return { status: 'skipped', error: 'subscriptions_gone' }
  return { status: passing ? 'queued' : 'failed', error: errors.join(' | ').slice(0, 500) }
}

// ------------------------------------------------------------------- sms

const APP_URL = (Deno.env.get('APP_URL') ?? '').replace(/\/+$/, '')

async function sendSms(db: Db, row: OutboxRow): Promise<Outcome> {
  const to = row.payload.phone
  if (!to) return { status: 'skipped', error: 'no_phone' }
  const l = asLocale(row.locale)
  const { title, body } = render(l, row.payload)
  const link = APP_URL ? `${APP_URL}${await linkFor(db, row.payload)}` : ''
  const text = [`${say(l, 'app')} · ${title}`, body, link].filter(Boolean).join('\n')
  try {
    const r = await smsProvider().send({ to, text, locale: l })
    if (r.ok) return { status: 'sent' }
    if (r.notConfigured) return { status: 'skipped', error: r.error }
    return { status: r.retry ? 'queued' : 'failed', error: r.error }
  } catch (e) {
    return { status: 'queued', error: errText(e) }
  }
}

// ------------------------------------------------------------------ serve

/** Constant-time string comparison, so the secret cannot be guessed from response timing. */
function same(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b)
  let diff = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}

Deno.serve(async (req) => {
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const url = Deno.env.get('SUPABASE_URL') ?? ''
  if (!serviceKey || !url) return Response.json({ error: 'missing_env' }, { status: 500 })
  // Called by pg_cron (x-outbox-token, a shared secret kept in Vault and in the function's secrets)
  // or by an operator with the service-role key.
  const token = Deno.env.get('OUTBOX_TOKEN') ?? ''
  const viaCron = !!token && same(req.headers.get('x-outbox-token') ?? '', token)
  if (!viaCron && !same(req.headers.get('authorization') ?? '', `Bearer ${serviceKey}`)) return Response.json({ error: 'forbidden' }, { status: 403 })

  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await db.rpc('claim_outbox', { p_limit: BATCH })
  if (error) return Response.json({ error: error.message }, { status: 500 })

  const rows = (data ?? []) as OutboxRow[]
  const counts = { sent: 0, failed: 0, skipped: 0, retry: 0 }
  for (const row of rows) {
    let out: Outcome
    try {
      out = row.channel === 'push' ? await sendPush(db, row) : await sendSms(db, row)
    } catch (e) {
      out = { status: 'queued', error: errText(e) }
    }
    // Out of attempts: a passing failure becomes a failure.
    if (out.status === 'queued' && row.attempts >= MAX_ATTEMPTS) out = { status: 'failed', error: out.error }
    const { error: upErr } = await db.from('outbox').update({
      status: out.status,
      last_error: out.error ?? null,
      sent_at: out.status === 'sent' ? new Date().toISOString() : null,
    }).eq('id', row.id)
    if (upErr) console.error('outbox update', row.id, upErr.message)
    if (out.status === 'queued') counts.retry++
    else counts[out.status]++
  }
  return Response.json({ claimed: rows.length, ...counts })
})
