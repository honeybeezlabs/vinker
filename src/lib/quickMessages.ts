// One-tap messages to a student: payment request, lesson reminder, lesson summary, thanks for a
// payment, running late, good luck in the test, or a free message.
//
// Pure: no DB, no app language. A message is written in the STUDENT's language (he/ar/ru), which
// is not the instructor's screen language, so the wording lives here, not in the i18n catalogs.
// The reminder matches the automatic one the database sends (private.reminder_text in
// supabase/migrations/20261127000010_reminders.sql): change both together.
// Hebrew stays gender-neutral ("יש לך", "נתראה"), and nothing assumes a car: the same words work
// for a motorcycle, truck, bus or tractor student.

export const QUICK_LANGS = ['he', 'ar', 'ru'] as const
export type QuickLang = (typeof QUICK_LANGS)[number]

export const TEMPLATE_KEYS = ['payment', 'reminder', 'summary', 'thanks', 'late', 'goodLuck', 'free'] as const
export type TemplateKey = (typeof TEMPLATE_KEYS)[number]

/** Why the sheet was opened; puts the matching template first. */
export type QuickContext = 'debt' | 'reminder' | 'summary' | 'thanks' | 'late' | 'test' | 'free'
const CONTEXT_TEMPLATE: Record<QuickContext, TemplateKey> = {
  debt: 'payment', reminder: 'reminder', summary: 'summary', thanks: 'thanks', late: 'late', test: 'goodLuck', free: 'free',
}

export interface QuickLesson {
  startsAt: string | Date
  kind?: string | null
  pickup?: string | null
  vehicle?: string | null
}

export interface QuickParams {
  /** Full name is fine: only the first word is used. */
  studentName: string
  instructorName?: string | null
  /** What the student owes (payment) or paid (thanks), in shekels. */
  amount?: number | null
  lesson?: QuickLesson | null
  /** The lesson summary text (written by the instructor, sent as is). */
  summary?: string | null
  /** Running late by this many minutes. */
  minutes?: number | null
  now?: Date
}

const TZ = 'Asia/Jerusalem'
const isLang = (x: string | null | undefined): x is QuickLang => !!x && (QUICK_LANGS as readonly string[]).includes(x)

/** The student's app language if it is one of ours, else their spoken language, else Hebrew. */
export function pickLanguage(o: { appLocale?: string | null; spokenLanguage?: string | null }): QuickLang {
  if (isLang(o.appLocale)) return o.appLocale
  if (isLang(o.spokenLanguage)) return o.spokenLanguage
  return 'he'
}

export const firstName = (full: string | null | undefined) => (full ?? '').trim().split(/\s+/)[0] ?? ''

// ---- numbers, days and times, in Israel time --------------------------------------------------

/** "₪570" in Hebrew and Arabic, "570 ₪" in Russian; agorot only when there are some. */
export function formatAmount(n: number, lang: QuickLang): string {
  const v = Math.abs(Number(n) || 0)
  const digits = Number.isInteger(v) ? 0 : 2
  const num = new Intl.NumberFormat(lang === 'ru' ? 'ru-RU' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v)
  return lang === 'ru' ? `${num} ₪` : `₪${num}`
}

const dayKeyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const toDate = (d: string | Date) => (typeof d === 'string' ? new Date(d) : d)
const dayKey = (d: Date) => dayKeyFmt.format(d)

/** "11:40" in Israel time. */
export const lessonTime = (d: string | Date) => timeFmt.format(toDate(d))
/** "03.12" in Israel time. */
export function shortDate(d: string | Date): string {
  const [, m, day] = dayKey(toDate(d)).split('-')
  return `${day}.${m}`
}
/** Calendar days from today to the date, in Israel time (0 = today, 1 = tomorrow, -1 = yesterday). */
export function dayDiff(d: string | Date, now = new Date()): number {
  return Math.round((Date.parse(`${dayKey(toDate(d))}T00:00:00Z`) - Date.parse(`${dayKey(now)}T00:00:00Z`)) / 86_400_000)
}
const weekday = (d: string | Date) => new Date(`${dayKey(toDate(d))}T12:00:00Z`).getUTCDay()

const WEEKDAYS: Record<QuickLang, string[]> = {
  he: ['ביום ראשון', 'ביום שני', 'ביום שלישי', 'ביום רביעי', 'ביום חמישי', 'ביום שישי', 'בשבת'],
  ar: ['يوم الأحد', 'يوم الاثنين', 'يوم الثلاثاء', 'يوم الأربعاء', 'يوم الخميس', 'يوم الجمعة', 'يوم السبت'],
  ru: ['в воскресенье', 'в понедельник', 'во вторник', 'в среду', 'в четверг', 'в пятницу', 'в субботу'],
}
const TODAY: Record<QuickLang, string> = { he: 'היום', ar: 'اليوم', ru: 'сегодня' }
const TOMORROW: Record<QuickLang, string> = { he: 'מחר', ar: 'غدًا', ru: 'завтра' }

/** When, as it reads inside a sentence: "מחר", "ביום שלישי", "ב־03.12". */
export function lessonDay(d: string | Date, lang: QuickLang, now = new Date()): string {
  const diff = dayDiff(d, now)
  if (diff === 0) return TODAY[lang]
  if (diff === 1) return TOMORROW[lang]
  if (diff > 1 && diff < 7) return WEEKDAYS[lang][weekday(d)]!
  return { he: `ב־${shortDate(d)}`, ar: `في ${shortDate(d)}`, ru: shortDate(d) }[lang]
}

const KINDS: Record<QuickLang, Record<string, string>> = {
  he: { lesson: 'שיעור', double: 'שיעור כפול', test_prep: 'שיעור הכנה לטסט', internal_test: 'מבחן פנימי', test: 'טסט' },
  ar: { lesson: 'درس', double: 'درس مزدوج', test_prep: 'درس تحضير للامتحان', internal_test: 'امتحان داخلي', test: 'امتحان عملي' },
  ru: { lesson: 'урок', double: 'двойной урок', test_prep: 'урок подготовки к экзамену', internal_test: 'внутренний экзамен', test: 'экзамен' },
}
const kindWord = (kind: string | null | undefined, lang: QuickLang) => KINDS[lang][kind ?? 'lesson'] ?? KINDS[lang].lesson!

function minutesText(n: number, lang: QuickLang): string {
  if (lang === 'he') return n === 1 ? 'דקה' : `כ־${n} דקות`
  if (lang === 'ar') {
    const cat = new Intl.PluralRules('ar').select(n)
    if (cat === 'one') return 'دقيقة واحدة'
    if (cat === 'two') return 'دقيقتين'
    return cat === 'few' ? `${n} دقائق` : `${n} دقيقة`
  }
  const cat = new Intl.PluralRules('ru').select(n)
  return `${n} ${cat === 'one' ? 'минуту' : cat === 'few' ? 'минуты' : 'минут'}`
}

function greet(lang: QuickLang, first: string): string {
  if (lang === 'ar') return first ? `مرحبًا ${first}،` : 'مرحبًا،'
  if (lang === 'ru') return first ? `Привет, ${first}!` : 'Привет!'
  return first ? `היי ${first},` : 'היי,'
}
const sign = (name: string | null | undefined) => (name?.trim() ? `\n${name.trim()}` : '')

// ---- the templates ------------------------------------------------------------------------------

type Ctx = { lang: QuickLang; hi: string; p: QuickParams; now: Date }

function payment({ lang, hi, p }: Ctx): string {
  const owed = Number(p.amount ?? 0)
  const amt = formatAmount(owed, lang)
  if (lang === 'ar') return (owed > 0
    ? `${hi} بقي مبلغ ${amt} مستحق عن الدروس. أرجو تسويته في أقرب وقت. شكرًا!`
    : `${hi} أرجو تسوية الدفعة عن الدروس في أقرب وقت. شكرًا!`) + sign(p.instructorName)
  if (lang === 'ru') return (owed > 0
    ? `${hi} За уроки осталось оплатить ${amt}. Пожалуйста, внеси оплату в ближайшее время. Спасибо!`
    : `${hi} Пожалуйста, оплати уроки в ближайшее время. Спасибо!`) + sign(p.instructorName)
  return (owed > 0
    ? `${hi} נשארה יתרה של ${amt} לתשלום על השיעורים. אשמח להסדרה בהקדם. תודה!`
    : `${hi} אשמח להסדיר את התשלום על השיעורים בהקדם. תודה!`) + sign(p.instructorName)
}

function reminder({ lang, hi, p, now }: Ctx): string {
  const l = p.lesson
  if (!l) return free({ lang, hi, p, now })
  const day = lessonDay(l.startsAt, lang, now)
  const time = lessonTime(l.startsAt)
  const kind = kindWord(l.kind, lang)
  const vehicle = l.vehicle?.trim() ? ` (${l.vehicle.trim()})` : ''
  const pickup = l.pickup?.trim()
  if (lang === 'ar') return `${hi} تذكير: لديك ${kind} ${day} الساعة ${time}${vehicle}${pickup ? `، نلتقي في ${pickup}` : ''}. إلى اللقاء!`
  if (lang === 'ru') return `${hi} Напоминаю: ${kind} ${day} в ${time}${vehicle}${pickup ? `, встречаемся: ${pickup}` : ''}. До встречи!`
  return `${hi} תזכורת: יש לך ${kind} ${day} בשעה ${time}${vehicle}.${pickup ? ` נפגשים ב${pickup}.` : ''} נתראה!`
}

function summary({ lang, hi, p, now }: Ctx): string {
  const text = p.summary?.trim() ?? ''
  const diff = p.lesson ? dayDiff(p.lesson.startsAt, now) : null
  const date = p.lesson ? shortDate(p.lesson.startsAt) : ''
  if (lang === 'ar') {
    const title = diff === 0 ? 'ملخص درس اليوم' : diff === -1 ? 'ملخص درس الأمس' : diff === null ? 'ملخص الدرس' : `ملخص الدرس بتاريخ ${date}`
    return `${hi} ${title}:\n${text}\nنراك في الدرس القادم!`
  }
  if (lang === 'ru') {
    const title = diff === 0 ? 'Итоги сегодняшнего урока' : diff === -1 ? 'Итоги вчерашнего урока' : diff === null ? 'Итоги урока' : `Итоги урока ${date}`
    return `${hi} ${title}:\n${text}\nДо встречи на следующем уроке!`
  }
  const title = diff === 0 ? 'סיכום השיעור של היום' : diff === -1 ? 'סיכום השיעור של אתמול' : diff === null ? 'סיכום השיעור' : `סיכום השיעור מ־${date}`
  return `${hi} ${title}:\n${text}\nנתראה בשיעור הבא!`
}

function thanks({ lang, hi, p }: Ctx): string {
  const paid = Number(p.amount ?? 0)
  const amt = formatAmount(paid, lang)
  if (lang === 'ar') return (paid > 0 ? `${hi} وصلتني الدفعة بقيمة ${amt}. شكرًا جزيلًا!` : `${hi} وصلتني الدفعة. شكرًا جزيلًا!`) + sign(p.instructorName)
  if (lang === 'ru') return (paid > 0 ? `${hi} Оплата ${amt} получена. Большое спасибо!` : `${hi} Оплата получена. Большое спасибо!`) + sign(p.instructorName)
  return (paid > 0 ? `${hi} התשלום של ${amt} התקבל. תודה רבה!` : `${hi} התשלום התקבל. תודה רבה!`) + sign(p.instructorName)
}

function late({ lang, hi, p }: Ctx): string {
  const n = Math.max(1, Math.round(Number(p.minutes ?? 10)))
  if (lang === 'ar') return `${hi} أنا في الطريق، سأتأخر حوالي ${minutesText(n, lang)}. عذرًا على الانتظار!`
  if (lang === 'ru') return `${hi} Я уже в пути, но опоздаю примерно на ${minutesText(n, lang)}. Извини за ожидание!`
  return `${hi} אני בדרך, יש לי עיכוב של ${minutesText(n, lang)}. סליחה על ההמתנה!`
}

function goodLuck({ lang, hi, p, now }: Ctx): string {
  const l = p.lesson
  const diff = l ? dayDiff(l.startsAt, now) : null
  // Only a near day reads well here ("tomorrow"); a far one is left out.
  const day = l && diff !== null && diff >= 0 && diff < 7 ? lessonDay(l.startsAt, lang, now) : ''
  const internal = l?.kind === 'internal_test'
  const when = day ? ` ${day}` : ''
  if (lang === 'ar') return `${hi} بالتوفيق ${internal ? 'في الامتحان الداخلي' : 'في الامتحان العملي'}${when}! تدرّبنا جيدًا، والمهم الآن الهدوء والتركيز كما في الدروس. كلّي ثقة بك!`
  if (lang === 'ru') return `${hi} Удачи${when} ${internal ? 'на внутреннем экзамене' : 'на экзамене'}! Мы хорошо подготовились, теперь просто веди спокойно, как на уроках. Держу за тебя кулаки!`
  return `${hi} בהצלחה${when} ${internal ? 'במבחן הפנימי' : 'בטסט'}! עבדנו על הכול, עכשיו רק לנהוג רגוע כמו בשיעורים. מחזיקים לך אצבעות!`
}

function free({ hi }: Ctx): string {
  return `${hi} `
}

const TEMPLATES: Record<TemplateKey, (c: Ctx) => string> = { payment, reminder, summary, thanks, late, goodLuck, free }

/** The text of one template, in one language. */
export function quickMessage(key: TemplateKey, lang: QuickLang, p: QuickParams): string {
  const now = p.now ?? new Date()
  return TEMPLATES[key]({ lang, hi: greet(lang, firstName(p.studentName)), p, now })
}

/** Example values for showing the automatic reminder in settings, per message language. */
export const SAMPLE: Record<QuickLang, { name: string; pickup: string }> = {
  he: { name: 'נועה', pickup: 'תחנת הרכבת' },
  ar: { name: 'نور', pickup: 'محطة القطار' },
  ru: { name: 'Анна', pickup: 'у вокзала' },
}

// ---- which templates fit, and in what order -----------------------------------------------------

export interface QuickFacts {
  /** What the student owes (positive), 0 when even or in credit. */
  debt: number
  /** The next scheduled lesson, if any. */
  lesson?: (QuickLesson & { kind?: string | null }) | null
  /** A summary is there to send. */
  hasSummary: boolean
  context?: QuickContext | null
  now?: Date
}

/**
 * Templates that make sense now, most relevant first: the context's own template, then a debt,
 * a lesson today or tomorrow, a test coming up, a lesson about to start (running late), a summary.
 * A reminder needs a lesson and a summary needs a summary; the free message is always last.
 */
export function rankTemplates(f: QuickFacts): TemplateKey[] {
  const now = f.now ?? new Date()
  const lesson = f.lesson ?? null
  const diff = lesson ? dayDiff(lesson.startsAt, now) : null
  const minutesAway = lesson ? (toDate(lesson.startsAt).getTime() - now.getTime()) / 60000 : null
  const isTest = lesson?.kind === 'test' || lesson?.kind === 'internal_test'

  const available = new Set<TemplateKey>(TEMPLATE_KEYS)
  if (!lesson) available.delete('reminder')
  if (!f.hasSummary) available.delete('summary')

  const order: TemplateKey[] = []
  const push = (k: TemplateKey, when = true) => { if (when && available.has(k) && !order.includes(k)) order.push(k) }
  if (f.context) push(CONTEXT_TEMPLATE[f.context])
  push('payment', f.debt > 0)
  push('reminder', diff !== null && diff >= 0 && diff <= 1)
  push('goodLuck', isTest && diff !== null && diff >= 0 && diff <= 2)
  push('late', minutesAway !== null && minutesAway > -30 && minutesAway < 90)
  push('summary', f.hasSummary)
  for (const k of ['reminder', 'payment', 'summary', 'thanks', 'late', 'goodLuck'] as const) push(k)
  push('free')
  return order
}
