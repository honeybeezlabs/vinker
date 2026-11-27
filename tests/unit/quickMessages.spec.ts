import { describe, expect, it } from 'vitest'
import {
  QUICK_LANGS, TEMPLATE_KEYS, dayDiff, firstName, formatAmount, lessonDay, lessonTime, pickLanguage, quickMessage, rankTemplates,
} from '@/lib/quickMessages'

// Thursday 26 Nov 2026, 15:00 in Israel (UTC+2 in winter).
const NOW = new Date('2026-11-26T13:00:00Z')
const TOMORROW_1140 = '2026-11-27T09:40:00Z' // Friday 11:40 Israel
const TUESDAY_0900 = '2026-12-01T07:00:00Z' // Tuesday 09:00 Israel
const FAR = '2026-12-20T08:00:00Z'

describe('language choice', () => {
  it('prefers the app language, then the spoken language, then Hebrew', () => {
    expect(pickLanguage({ appLocale: 'ar', spokenLanguage: 'ru' })).toBe('ar')
    expect(pickLanguage({ appLocale: 'en', spokenLanguage: 'ru' })).toBe('ru')
    expect(pickLanguage({ appLocale: null, spokenLanguage: 'ar' })).toBe('ar')
    expect(pickLanguage({ appLocale: null, spokenLanguage: 'fr' })).toBe('he')
    expect(pickLanguage({})).toBe('he')
  })
})

describe('helpers', () => {
  it('takes the first name', () => {
    expect(firstName('  שלומי  כהן ')).toBe('שלומי')
    expect(firstName(null)).toBe('')
  })
  it('writes amounts the way each language reads them', () => {
    expect(formatAmount(570, 'he')).toBe('₪570')
    expect(formatAmount(1250, 'ar')).toBe('₪1,250')
    expect(formatAmount(1250, 'ru')).toMatch(/^1\s250 ₪$/)
    expect(formatAmount(99.5, 'he')).toBe('₪99.50')
    expect(formatAmount(-360, 'he')).toBe('₪360')
  })
  it('reads days and times in Israel time', () => {
    expect(lessonTime(TOMORROW_1140)).toBe('11:40')
    expect(dayDiff(TOMORROW_1140, NOW)).toBe(1)
    expect(dayDiff('2026-11-26T21:30:00Z', NOW)).toBe(0) // 23:30 in Israel, still today
    expect(dayDiff('2026-11-26T22:30:00Z', NOW)).toBe(1) // 00:30 in Israel, already tomorrow
  })
  it('names the day inside a sentence', () => {
    expect(lessonDay('2026-11-26T16:00:00Z', 'he', NOW)).toBe('היום')
    expect(lessonDay(TOMORROW_1140, 'he', NOW)).toBe('מחר')
    expect(lessonDay(TOMORROW_1140, 'ar', NOW)).toBe('غدًا')
    expect(lessonDay(TOMORROW_1140, 'ru', NOW)).toBe('завтра')
    expect(lessonDay(TUESDAY_0900, 'he', NOW)).toBe('ביום שלישי')
    expect(lessonDay(TUESDAY_0900, 'ru', NOW)).toBe('во вторник')
    expect(lessonDay(TUESDAY_0900, 'ar', NOW)).toBe('يوم الثلاثاء')
    expect(lessonDay(FAR, 'he', NOW)).toBe('ב־20.12')
  })
})

describe('templates', () => {
  const base = { studentName: 'שלומי כהן', instructorName: 'דנה לוי', now: NOW }

  it('asks for a payment with the amount owed, signed by the instructor', () => {
    const he = quickMessage('payment', 'he', { ...base, amount: 570 })
    expect(he).toBe('היי שלומי, נשארה יתרה של ₪570 לתשלום על השיעורים. אשמח להסדרה בהקדם. תודה!\nדנה לוי')
    expect(quickMessage('payment', 'ar', { ...base, studentName: 'محمد', amount: 570 })).toContain('₪570')
    expect(quickMessage('payment', 'ru', { ...base, studentName: 'Олег', amount: 570 })).toMatch(/^Привет, Олег! .*570 ₪/)
    expect(quickMessage('payment', 'he', { ...base, amount: 0 })).not.toMatch(/₪/)
  })

  it('reminds of a lesson in the same words as the automatic reminder', () => {
    const lesson = { startsAt: TOMORROW_1140, kind: 'lesson', pickup: 'תחנת הרכבת' }
    // Same shape as private.reminder_text in the reminders migration.
    expect(quickMessage('reminder', 'he', { ...base, lesson })).toBe('היי שלומי, תזכורת: יש לך שיעור מחר בשעה 11:40. נפגשים בתחנת הרכבת. נתראה!')
    expect(quickMessage('reminder', 'ar', { ...base, studentName: 'محمد', lesson: { ...lesson, pickup: 'المحطة' } }))
      .toBe('مرحبًا محمد، تذكير: لديك درس غدًا الساعة 11:40، نلتقي في المحطة. إلى اللقاء!')
    expect(quickMessage('reminder', 'ru', { ...base, studentName: 'Олег', lesson: { ...lesson, pickup: 'у вокзала' } }))
      .toBe('Привет, Олег! Напоминаю: урок завтра в 11:40, встречаемся: у вокзала. До встречи!')
    expect(quickMessage('reminder', 'he', { ...base, lesson: { startsAt: TOMORROW_1140 } })).toBe('היי שלומי, תזכורת: יש לך שיעור מחר בשעה 11:40. נתראה!')
  })

  it('names the lesson kind and the vehicle when there is one', () => {
    const msg = quickMessage('reminder', 'he', { ...base, lesson: { startsAt: TUESDAY_0900, kind: 'test', vehicle: 'Yamaha MT-07' } })
    expect(msg).toBe('היי שלומי, תזכורת: יש לך טסט ביום שלישי בשעה 09:00 (Yamaha MT-07). נתראה!')
  })

  it('sends a summary as written, under a dated title', () => {
    const msg = quickMessage('summary', 'he', { ...base, summary: '  עבדנו על חניה במקביל. ', lesson: { startsAt: '2026-11-26T08:00:00Z' } })
    expect(msg).toBe('היי שלומי, סיכום השיעור של היום:\nעבדנו על חניה במקביל.\nנתראה בשיעור הבא!')
    expect(quickMessage('summary', 'ru', { ...base, summary: 'x', lesson: { startsAt: '2026-11-25T08:00:00Z' } })).toContain('Итоги вчерашнего урока')
  })

  it('thanks for a payment, with or without the amount', () => {
    expect(quickMessage('thanks', 'he', { ...base, instructorName: null, amount: 360 })).toBe('היי שלומי, התשלום של ₪360 התקבל. תודה רבה!')
    expect(quickMessage('thanks', 'he', { ...base, instructorName: null })).toBe('היי שלומי, התשלום התקבל. תודה רבה!')
  })

  it('says how late, with the right plural', () => {
    expect(quickMessage('late', 'he', { ...base, minutes: 10 })).toContain('כ־10 דקות')
    expect(quickMessage('late', 'he', { ...base, minutes: 1 })).toContain('עיכוב של דקה')
    expect(quickMessage('late', 'ru', { ...base, minutes: 5 })).toContain('на 5 минут')
    expect(quickMessage('late', 'ru', { ...base, minutes: 2 })).toContain('на 2 минуты')
    expect(quickMessage('late', 'ar', { ...base, minutes: 10 })).toContain('10 دقائق')
    expect(quickMessage('late', 'ar', { ...base, minutes: 15 })).toContain('15 دقيقة')
  })

  it('wishes good luck, naming a near day only', () => {
    expect(quickMessage('goodLuck', 'he', { ...base, lesson: { startsAt: TOMORROW_1140, kind: 'test' } })).toMatch(/^היי שלומי, בהצלחה מחר בטסט!/)
    expect(quickMessage('goodLuck', 'he', { ...base, lesson: { startsAt: FAR, kind: 'test' } })).toMatch(/^היי שלומי, בהצלחה בטסט!/)
    expect(quickMessage('goodLuck', 'ru', { ...base, studentName: 'Олег', lesson: { startsAt: TOMORROW_1140, kind: 'internal_test' } })).toMatch(/^Привет, Олег! Удачи завтра на внутреннем экзамене!/)
  })

  it('starts a free message with a greeting', () => {
    expect(quickMessage('free', 'he', base)).toBe('היי שלומי, ')
    expect(quickMessage('free', 'ru', { ...base, studentName: '' })).toBe('Привет! ')
  })

  it('never writes car-only words or slash gender forms', () => {
    for (const lang of QUICK_LANGS) {
      for (const k of TEMPLATE_KEYS) {
        const msg = quickMessage(k, lang, { ...base, amount: 100, summary: 's', minutes: 10, lesson: { startsAt: TOMORROW_1140, kind: 'lesson', pickup: 'p' } })
        expect(msg).not.toMatch(/רכב|سيارة|машин|автомобил/)
        expect(msg).not.toMatch(/\p{L}\/\p{L}/u)
      }
    }
  })
})

describe('template order', () => {
  const lessonTomorrow = { startsAt: TOMORROW_1140, kind: 'lesson' }
  it('puts a debt first, then a lesson tomorrow', () => {
    expect(rankTemplates({ debt: 360, lesson: lessonTomorrow, hasSummary: false, now: NOW }).slice(0, 2)).toEqual(['payment', 'reminder'])
    expect(rankTemplates({ debt: 0, lesson: lessonTomorrow, hasSummary: true, now: NOW })[0]).toBe('reminder')
  })
  it('lets the context lead', () => {
    expect(rankTemplates({ debt: 360, lesson: lessonTomorrow, hasSummary: true, context: 'summary', now: NOW })[0]).toBe('summary')
    expect(rankTemplates({ debt: 0, lesson: null, hasSummary: false, context: 'debt', now: NOW })[0]).toBe('payment')
  })
  it('hides a reminder without a lesson and a summary without a summary; free is last', () => {
    const order = rankTemplates({ debt: 0, lesson: null, hasSummary: false, now: NOW })
    expect(order).not.toContain('reminder')
    expect(order).not.toContain('summary')
    expect(order[order.length - 1]).toBe('free')
  })
  it('brings good luck up before a test and running late up before a lesson', () => {
    expect(rankTemplates({ debt: 0, lesson: { startsAt: TOMORROW_1140, kind: 'test' }, hasSummary: false, now: NOW }).slice(0, 2)).toEqual(['reminder', 'goodLuck'])
    const soon = { startsAt: new Date(NOW.getTime() + 20 * 60000), kind: 'lesson' }
    expect(rankTemplates({ debt: 0, lesson: soon, hasSummary: false, now: NOW }).slice(0, 2)).toEqual(['reminder', 'late'])
  })
})
