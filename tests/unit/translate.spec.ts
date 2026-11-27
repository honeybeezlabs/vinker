import { describe, expect, it, vi } from 'vitest'
import {
  SPOKEN_LANGUAGES, TranslateUnavailable, googleTranslateUrl, languageName, likelyDiffers, scriptLanguage, targetLanguage,
  translateOnDevice, translatorSupport,
} from '@/lib/translate'
import { groupByDay, upsertMessage, type Message } from '@/lib/messages'

describe('target language', () => {
  it('a student reads in their spoken language, else the app language', () => {
    expect(targetLanguage({ role: 'student', spokenLanguage: 'fr', appLocale: 'he' })).toBe('fr')
    expect(targetLanguage({ role: 'student', spokenLanguage: null, appLocale: 'ru' })).toBe('ru')
  })
  it('an instructor reads in the app language, whatever the student speaks', () => {
    expect(targetLanguage({ role: 'instructor', spokenLanguage: 'fr', appLocale: 'ar' })).toBe('ar')
  })
})

describe('Google Translate link', () => {
  it('prefills the text and the target, source auto', () => {
    const url = new URL(googleTranslateUrl('שלום, נתראה מחר ב־8 & לא לאחר', 'fr'))
    expect(url.origin + url.pathname).toBe('https://translate.google.com/')
    expect(url.searchParams.get('sl')).toBe('auto')
    expect(url.searchParams.get('tl')).toBe('fr')
    expect(url.searchParams.get('op')).toBe('translate')
    expect(url.searchParams.get('text')).toBe('שלום, נתראה מחר ב־8 & לא לאחר')
  })
  it('uses Google\'s codes for Hebrew and Chinese', () => {
    expect(new URL(googleTranslateUrl('hi', 'he')).searchParams.get('tl')).toBe('iw')
    expect(new URL(googleTranslateUrl('hi', 'zh')).searchParams.get('tl')).toBe('zh-CN')
  })
})

describe('script detection', () => {
  it('names the language a script points to', () => {
    expect(scriptLanguage('נתראה מחר בשמונה')).toBe('he')
    expect(scriptLanguage('أراك غدًا')).toBe('ar')
    expect(scriptLanguage('До завтра')).toBe('ru')
    expect(scriptLanguage('До зустрічі, їдемо')).toBe('uk')
    expect(scriptLanguage('ሰላም')).toBe('am')
    expect(scriptLanguage('Bonjour, à demain')).toBeNull()
  })
  it('offers translation unless the script matches the reader', () => {
    expect(likelyDiffers('נתראה מחר', 'he')).toBe(false)
    expect(likelyDiffers('נתראה מחר', 'fr')).toBe(true)
    expect(likelyDiffers('Bonjour', 'fr')).toBe(true) // Latin cannot be told apart
    expect(likelyDiffers('Привет', 'ru')).toBe(false)
  })
  it('names languages in the app language', () => {
    expect(languageName('fr', 'he')).toBe('צרפתית')
    expect(languageName(null, 'ru')).toBe('иврит')
    expect(SPOKEN_LANGUAGES).toContain('ti')
  })
})

describe('on-device translator', () => {
  const fakeTranslator = (availability: string) => {
    const translate = vi.fn(async (text: string) => `FR:${text}`)
    const create = vi.fn(async (o: { monitor?: (m: { addEventListener: (t: string, fn: (e: { loaded: number }) => void) => void }) => void }) => {
      o.monitor?.({ addEventListener: (_t, fn) => { fn({ loaded: 0.5 }); fn({ loaded: 1 }) } })
      return { translate }
    })
    return { Translator: { availability: vi.fn(async () => availability), create }, translate, create }
  }

  it('detects the API on the global', () => {
    expect(translatorSupport({})).toBe('web')
    expect(translatorSupport({ Translator: {} })).toBe('web')
    expect(translatorSupport(fakeTranslator('available'))).toBe('native')
  })
  it('translates with the detected source, reporting download progress', async () => {
    const g = fakeTranslator('downloadable')
    const progress: number[] = []
    await expect(translateOnDevice('נתראה מחר', 'fr', (p) => progress.push(p), g)).resolves.toBe('FR:נתראה מחר')
    expect(g.Translator.availability).toHaveBeenCalledWith({ sourceLanguage: 'he', targetLanguage: 'fr' })
    expect(progress).toEqual([0.5, 1])
  })
  it('prefers LanguageDetector when present', async () => {
    const g = { ...fakeTranslator('available'), LanguageDetector: { availability: async () => 'available', create: async () => ({ detect: async () => [{ detectedLanguage: 'es', confidence: 0.9 }] }) } }
    await translateOnDevice('Hasta mañana', 'he', undefined, g)
    expect(g.Translator.availability).toHaveBeenCalledWith({ sourceLanguage: 'es', targetLanguage: 'he' })
  })
  it('gives way to the web page when it cannot translate', async () => {
    await expect(translateOnDevice('נתראה', 'fr', undefined, {})).rejects.toBeInstanceOf(TranslateUnavailable)
    await expect(translateOnDevice('נתראה', 'am', undefined, fakeTranslator('unavailable'))).rejects.toMatchObject({ reason: 'unsupported_pair' })
    await expect(translateOnDevice('Bonjour', 'he', undefined, fakeTranslator('available'))).rejects.toMatchObject({ reason: 'unknown_source' })
  })
})

describe('message thread helpers', () => {
  const m = (id: string, created_at: string): Message => ({ id, created_at, student_id: 's', instructor_id: 'i', sender_id: 'i', body: id, read_at: null })
  it('groups by Israeli day (22:30 UTC in November is already the next day in Israel)', () => {
    const days = groupByDay([m('a', '2026-11-26T08:00:00Z'), m('b', '2026-11-26T22:30:00Z'), m('c', '2026-11-27T09:00:00Z')])
    expect(days.map((d) => [d.day, d.items.map((x) => x.id)])).toEqual([['2026-11-26', ['a']], ['2026-11-27', ['b', 'c']]])
  })
  it('upserts by id and keeps time order', () => {
    const list = [m('a', '2026-11-26T08:00:00Z'), m('c', '2026-11-26T10:00:00Z')]
    expect(upsertMessage(list, m('b', '2026-11-26T09:00:00Z')).map((x) => x.id)).toEqual(['a', 'b', 'c'])
    expect(upsertMessage(list, { ...m('a', '2026-11-26T08:00:00Z'), read_at: 'x' })[0]!.read_at).toBe('x')
  })
})
