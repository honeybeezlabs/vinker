import { describe, expect, it } from 'vitest'
import { findStudent, normalize, parseIntent, skeleton } from '@/lib/voiceIntents'
import he from '@/i18n/he/voice.json'
import ar from '@/i18n/ar/voice.json'
import ru from '@/i18n/ru/voice.json'

const students = [
  { id: 'noa', full_name: 'נועה כהן' },
  { id: 'omer', full_name: 'עומר פרץ' },
  { id: 'gal', full_name: 'גל אברהם' },
  { id: 'shir', full_name: 'שיר לוי' },
  { id: 'itai', full_name: 'איתי מזרחי' },
]
const who = (spoken: string) => findStudent(spoken, students).match?.id ?? null

describe('normalize', () => {
  it('drops punctuation, niqqud, diacritics and quote marks', () => {
    expect(normalize('  מִי הַבָּא?! ')).toBe('מי הבא')
    expect(normalize('תקריא את הלו״ז')).toBe('תקריא את הלוז')
    expect(normalize('مَنْ التّالي؟')).toBe('من التالي')
    expect(normalize('Кто следующий? Ёлка')).toBe('кто следующий елка')
  })
})

describe('parseIntent: Hebrew', () => {
  it.each([
    ['מי הבא?', 'next'],
    ['מה השיעור הבא שלי', 'next'],
    ['השיעור הבא', 'next'],
    ['כמה שיעורים יש לי היום?', 'todayCount'],
    ['כמה שיעורים היום', 'todayCount'],
    ['תקריא לי את הלו״ז של היום', 'schedule'],
    ['מה יש לי היום', 'schedule'],
    ['סדר היום', 'schedule'],
  ])('%s → %s', (text, kind) => expect(parseIntent(text).kind).toBe(kind))

  it('finds the name in "when / call / remind"', () => {
    expect(parseIntent('מתי השיעור הבא של נועה?')).toEqual({ kind: 'studentNext', name: 'נועה' })
    expect(parseIntent('מתי יש לעומר שיעור')).toEqual({ kind: 'studentNext', name: 'לעומר' })
    expect(parseIntent('השיעור הבא של גל')).toEqual({ kind: 'studentNext', name: 'גל' })
    expect(parseIntent('תתקשר לעומר')).toEqual({ kind: 'call', name: 'לעומר' })
    expect(parseIntent('תחייגי לנועה כהן בבקשה')).toEqual({ kind: 'call', name: 'לנועה כהן' })
    expect(parseIntent('תזכיר לי על מה לעבוד עם גל')).toEqual({ kind: 'notes', name: 'גל' })
  })
})

describe('parseIntent: Arabic', () => {
  it.each([
    ['مين التالي؟', 'next'],
    ['شو درسي الجاي', 'next'],
    ['الدرس القادم', 'next'],
    ['كم درس عندي اليوم؟', 'todayCount'],
    ['قديش درس اليوم', 'todayCount'],
    ['اقرأ برنامج اليوم', 'schedule'],
    ['شو عندي اليوم', 'schedule'],
  ])('%s → %s', (text, kind) => expect(parseIntent(text).kind).toBe(kind))

  it('finds the name', () => {
    expect(parseIntent('متى الدرس الجاي لعومر؟')).toEqual({ kind: 'studentNext', name: 'لعومر' })
    expect(parseIntent('اتصل بنوعا')).toEqual({ kind: 'call', name: 'بنوعا' })
    expect(parseIntent('ذكّرني على شو نشتغل مع غال')).toEqual({ kind: 'notes', name: 'غال' })
  })
})

describe('parseIntent: Russian', () => {
  it.each([
    ['Кто следующий?', 'next'],
    ['Какой у меня следующий урок', 'next'],
    ['Сколько у меня сегодня уроков?', 'todayCount'],
    ['Прочитай расписание на сегодня', 'schedule'],
    ['Что у меня сегодня', 'schedule'],
  ])('%s → %s', (text, kind) => expect(parseIntent(text).kind).toBe(kind))

  it('finds the name', () => {
    expect(parseIntent('Когда следующий урок у Омера?')).toEqual({ kind: 'studentNext', name: 'омера' })
    expect(parseIntent('Позвони Гале')).toEqual({ kind: 'call', name: 'гале' })
    expect(parseIntent('Напомни, над чем работать с Омером')).toEqual({ kind: 'notes', name: 'омером' })
  })
})

describe('parseIntent: anything else', () => {
  it('is unknown', () => {
    expect(parseIntent('')).toEqual({ kind: 'unknown' })
    expect(parseIntent('מזג האוויר')).toEqual({ kind: 'unknown' })
    expect(parseIntent('какая погода')).toEqual({ kind: 'unknown' })
  })
  it('a call without a name still is a call', () => {
    expect(parseIntent('תתקשר')).toEqual({ kind: 'call', name: '' })
  })
})

describe('the suggested commands on screen parse in their own language', () => {
  for (const [lang, file] of [['he', he], ['ar', ar], ['ru', ru]] as const) {
    it(lang, () => {
      expect(parseIntent(file.examples.next).kind).toBe('next')
      expect(parseIntent(file.examples.today).kind).toBe('todayCount')
      expect(parseIntent(file.examples.schedule).kind).toBe('schedule')
    })
  }
})

describe('findStudent', () => {
  it('matches exact, prefixed and near-miss Hebrew names', () => {
    expect(who('נועה')).toBe('noa')
    expect(who('לנועה')).toBe('noa')
    expect(who('לעומר')).toBe('omer')
    expect(who('איתי')).toBe('itai')
    expect(who('איתן מזרחי')).toBe('itai')
    expect(who('שיר')).toBe('shir')
  })
  it('matches names heard in Arabic or Russian script', () => {
    expect(skeleton('עומר')).toBe(skeleton('Омер'))
    expect(who('عومر')).toBe('omer')
    expect(who('بنوعا')).toBe('noa')
    expect(who('غال')).toBe('gal')
    expect(who('Омером')).toBe('omer')
    expect(who('Гале')).toBe('gal')
    expect(who('Ноа Коэн')).toBe('noa')
  })
  it('returns the candidates when two students share a name', () => {
    const r = findStudent('נועה', [...students, { id: 'noa2', full_name: 'נועה לוי' }])
    expect(r.match).toBeNull()
    expect(r.options.map((s) => s.id).sort()).toEqual(['noa', 'noa2'])
  })
  it('finds nobody for nothing', () => {
    expect(findStudent('', students)).toEqual({ match: null, options: [] })
    expect(who('זאב')).toBeNull()
  })
})
