// Every date the user sees is Israel time, whatever the device says.
import { addDays, differenceInCalendarDays, isSameDay as dfIsSameDay } from 'date-fns'
import { formatInTimeZone, fromZonedTime, toZonedTime } from 'date-fns-tz'
import { ar, he, ru } from 'date-fns/locale'
import { labels, locale, t } from '@/i18n'

export const TZ = 'Asia/Jerusalem'

const DAYS = ['0', '1', '2', '3', '4', '5', '6'] as const
/** Index 0 = Sunday. Translated on access. */
export const WEEKDAYS_SHORT = labels('common.weekdaysShort', DAYS) as unknown as Record<number, string>
export const WEEKDAYS_LONG = labels('common.weekdaysLong', DAYS) as unknown as Record<number, string>

const DF = { he, ar, ru }
const fmt = (date: Date | string, pattern: string) =>
  formatInTimeZone(typeof date === 'string' ? new Date(date) : date, TZ, pattern, { locale: DF[locale.value] })
// Patterns that read differently per language ("16 בנובמבר" / "16 نوفمبر" / "16 ноября").
const DAY_MONTH = { he: 'd בMMMM', ar: 'd MMMM', ru: 'd MMMM' }
const WEEKDAY = { he: 'EEEE', ar: 'EEEE', ru: 'EEEE' }

/** "14:30" */
export const formatTime = (d: Date | string) => fmt(d, 'HH:mm')
/** "16.11.26" — for tight cells */
export const formatDateShort = (d: Date | string) => fmt(d, 'dd.MM.yy')
/** "16.11.2026" */
export const formatDate = (d: Date | string) => fmt(d, 'dd.MM.yyyy')
/** "יום ראשון, 16 בנובמבר" — the he locale's EEEE already carries "יום" */
export const formatDayLong = (d: Date | string) => `${fmt(d, WEEKDAY[locale.value])}, ${fmt(d, DAY_MONTH[locale.value])}`
/** "16 בנובמבר" */
export const formatDayShort = (d: Date | string) => fmt(d, DAY_MONTH[locale.value])
/** "נובמבר 2026" */
export const formatMonth = (d: Date | string) => fmt(d, locale.value === 'ru' ? 'LLLL yyyy' : 'MMMM yyyy')
/** "2026-11-16" in Israel time — the key for grouping and for the available_slots RPC */
export const dateKey = (d: Date | string) => formatInTimeZone(new Date(d), TZ, 'yyyy-MM-dd')
/** Day of week in Israel time, 0 = Sunday */
export const weekdayOf = (d: Date | string) => Number(formatInTimeZone(new Date(d), TZ, 'i')) % 7
export const dayOfMonth = (d: Date | string) => fmt(d, 'd')

/** The Date that is local midnight (Israel) of the given calendar day. */
export const startOfIsraelDay = (d: Date | string) => fromZonedTime(`${dateKey(d)}T00:00:00`, TZ)

/** Build an instant from an Israel date key and "HH:mm". */
export const israelDateTime = (key: string, time: string) => fromZonedTime(`${key}T${time}:00`, TZ)

export const todayKey = () => dateKey(new Date())
export const addDaysKey = (key: string, n: number) => dateKey(addDays(fromZonedTime(`${key}T12:00:00`, TZ), n))
export const isSameIsraelDay = (a: Date | string, b: Date | string) =>
  dfIsSameDay(toZonedTime(new Date(a), TZ), toZonedTime(new Date(b), TZ))

/** "היום" / "מחר" / "יום שלישי" / "יום שלישי, 18 בנובמבר" */
export function relativeDayLabel(d: Date | string, now = new Date()): string {
  const diff = differenceInCalendarDays(toZonedTime(new Date(d), TZ), toZonedTime(now, TZ))
  if (diff === 0) return t('common.today')
  if (diff === 1) return t('common.tomorrow')
  if (diff > 1 && diff < 7) return fmt(d, WEEKDAY[locale.value])
  return formatDayLong(d)
}

/** Sunday → Saturday keys of the week containing the key. */
export function weekKeys(key: string): string[] {
  const start = addDaysKey(key, -weekdayOf(israelDateTime(key, '12:00')))
  return Array.from({ length: 7 }, (_, i) => addDaysKey(start, i))
}

export function greeting(now = new Date()): string {
  const hour = Number(fmt(now, 'H'))
  if (hour < 5) return t('common.greeting.night')
  if (hour < 12) return t('common.greeting.morning')
  if (hour < 17) return t('common.greeting.noon')
  if (hour < 21) return t('common.greeting.evening')
  return t('common.greeting.night')
}

export const minutesBetween = (a: Date | string, b: Date | string) =>
  Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000)

/** "שיעור אחד" / "3 שיעורים" */
export const lessonsCount = (n: number) => t('common.lessonsCount', { count: n })

// "09:00–10:40" in a right-to-left line. The en dash is direction-neutral, so in Hebrew text the two
// times swap sides ("10:40–09:00"); a left-to-right isolate (LRI … PDI) keeps them in reading order.
export function timeRange(from: string, to: string): string {
  return `⁦${from}–${to}⁩`
}
