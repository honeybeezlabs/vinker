// Free translation for messages and lesson summaries, only when the reader taps.
//
// 1. The browser's own on-device Translator API (Chrome desktop 138+). Nothing leaves the device.
//    Shape, per developer.chrome.com/docs/ai/translator-api and MDN:
//      Translator.availability({ sourceLanguage, targetLanguage }) →
//        'available' | 'downloadable' | 'downloading' | 'unavailable' (or null)
//      Translator.create({ sourceLanguage, targetLanguage, monitor(m) { m.addEventListener('downloadprogress', e => e.loaded) } })
//        (needs a user tap when a model has to be downloaded)
//      translator.translate(text) → Promise<string>
//    The source language comes from LanguageDetector when present (detect(text) → [{ detectedLanguage, confidence }]),
//    else from the script the text is written in.
// 2. Anywhere else (Safari, Firefox, phones): a link to Google Translate's free web page with the
//    text and target filled in. The text goes to Google only when the reader taps that link.
// No paid API, no key.
import { locale } from '@/i18n'

/** The languages a student can speak with the instructor, in the order the form lists them. */
export const SPOKEN_LANGUAGES = ['he', 'ar', 'ru', 'en', 'fr', 'am', 'es', 'uk', 'ti', 'pt', 'de', 'it', 'ro', 'fa', 'tr', 'zh'] as const
export type SpokenLanguage = (typeof SPOKEN_LANGUAGES)[number]

/** A language's name in the current app language ("צרפתית", "французский"), or its code. */
export function languageName(code: string | null | undefined, inLocale: string = locale.value): string {
  const c = code || 'he'
  try {
    return new Intl.DisplayNames([inLocale], { type: 'language' }).of(c) ?? c
  } catch {
    return c
  }
}

/**
 * The language the reader wants text in. A student reads in the language they speak with the
 * instructor (Hebrew when none is set falls back to the app language); an instructor in the app language.
 */
export function targetLanguage(o: { role: 'instructor' | 'student' | null; spokenLanguage?: string | null; appLocale: string }): string {
  if (o.role === 'student' && o.spokenLanguage) return o.spokenLanguage
  return o.appLocale
}

/** Google Translate's free page, with the text and target prefilled. */
export function googleTranslateUrl(text: string, target: string, source = 'auto'): string {
  // Google's page knows Hebrew as "iw" and plain Chinese as "zh-CN".
  const g = (c: string) => (c === 'he' ? 'iw' : c === 'zh' ? 'zh-CN' : c)
  const q = new URLSearchParams({ sl: source === 'auto' ? 'auto' : g(source), tl: g(target), text, op: 'translate' })
  return `https://translate.google.com/?${q.toString()}`
}

// --------------------------------------------------------------- scripts

const SCRIPTS: Array<[RegExp, string | null]> = [
  [/[֐-׿]/g, 'he'],
  [/[؀-ۿݐ-ݿ]/g, 'ar'], // Arabic script: Arabic or Persian; Persian letters below
  [/[Ѐ-ӿ]/g, 'ru'],             // Cyrillic: Russian or Ukrainian; Ukrainian letters below
  [/[ሀ-፿]/g, 'am'],             // Ethiopic: Amharic or Tigrinya
  [/[一-鿿]/g, 'zh'],
  [/[A-Za-zÀ-ɏ]/g, null],       // Latin: many languages, no guess
]

/** The language a text's script points to, when the script says enough; null when it does not. */
export function scriptLanguage(text: string): string | null {
  let best: string | null = null
  let bestCount = 0
  let latin = 0
  for (const [re, lang] of SCRIPTS) {
    const n = text.match(re)?.length ?? 0
    if (lang === null) { latin = n; continue }
    if (n > bestCount) { best = lang; bestCount = n }
  }
  if (!best || latin > bestCount) return null
  if (best === 'ar' && /[پچژگک]/.test(text)) return 'fa'
  if (best === 'ru' && /[іїєґІЇЄҐ]/.test(text)) return 'uk'
  return best
}

/**
 * Is the text probably in another language than the reader's? True unless its script points to
 * the target (a Hebrew text for a Hebrew reader). Latin text always offers the button, since
 * English and French cannot be told apart by script.
 */
export function likelyDiffers(text: string, target: string): boolean {
  return scriptLanguage(text) !== target
}

// ------------------------------------------------------------- the API

type Availability = 'available' | 'downloadable' | 'downloading' | 'unavailable' | null
interface DownloadMonitor { addEventListener(type: 'downloadprogress', fn: (e: { loaded: number }) => void): void }
interface TranslatorInstance { translate(text: string): Promise<string>; destroy?(): void }
interface TranslatorStatic {
  availability(o: { sourceLanguage: string; targetLanguage: string }): Promise<Availability>
  create(o: { sourceLanguage: string; targetLanguage: string; monitor?: (m: DownloadMonitor) => void }): Promise<TranslatorInstance>
}
interface DetectorInstance { detect(text: string): Promise<Array<{ detectedLanguage: string; confidence: number }>> }
interface DetectorStatic {
  availability(o?: object): Promise<Availability>
  create(o?: { monitor?: (m: DownloadMonitor) => void }): Promise<DetectorInstance>
}

/** 'native' when the browser carries the on-device Translator API, else 'web' (Google's page). */
export function translatorSupport(g: object = globalThis): 'native' | 'web' {
  const T = (g as { Translator?: Partial<TranslatorStatic> }).Translator
  return T && typeof T.availability === 'function' && typeof T.create === 'function' ? 'native' : 'web'
}

const translators = new Map<string, Promise<TranslatorInstance>>()
let detector: Promise<DetectorInstance> | null = null

/** The source language: LanguageDetector when present and confident, else the script. */
async function detectSource(text: string, g: object): Promise<string | null> {
  const D = (g as { LanguageDetector?: DetectorStatic }).LanguageDetector
  if (D && typeof D.create === 'function') {
    try {
      const a = await D.availability()
      if (a && a !== 'unavailable') {
        detector ??= D.create()
        const [top] = await (await detector).detect(text)
        if (top && top.confidence >= 0.5 && top.detectedLanguage !== 'und') return top.detectedLanguage.split('-')[0]!
      }
    } catch { detector = null }
  }
  return scriptLanguage(text)
}

export class TranslateUnavailable extends Error {
  constructor(public reason: 'no_api' | 'unknown_source' | 'same_language' | 'unsupported_pair' | 'failed') { super(`translate:${reason}`) }
}

/**
 * Translate on the device. `onProgress` gets 0..1 while a language model downloads. Throws
 * TranslateUnavailable when the device cannot do it; the caller then offers Google's page.
 */
export async function translateOnDevice(text: string, target: string, onProgress?: (loaded: number) => void, g: object = globalThis): Promise<string> {
  if (translatorSupport(g) !== 'native') throw new TranslateUnavailable('no_api')
  const T = (g as { Translator: TranslatorStatic }).Translator
  const source = await detectSource(text, g)
  if (!source) throw new TranslateUnavailable('unknown_source')
  if (source === target) throw new TranslateUnavailable('same_language')
  const pair = `${source}>${target}`
  let a: Availability
  try { a = await T.availability({ sourceLanguage: source, targetLanguage: target }) } catch { throw new TranslateUnavailable('failed') }
  if (!a || a === 'unavailable') throw new TranslateUnavailable('unsupported_pair')
  let made = translators.get(pair)
  if (!made) {
    made = T.create({
      sourceLanguage: source,
      targetLanguage: target,
      monitor: (m) => m.addEventListener('downloadprogress', (e) => onProgress?.(e.loaded)),
    })
    translators.set(pair, made)
  }
  try {
    return await (await made).translate(text)
  } catch {
    translators.delete(pair)
    throw new TranslateUnavailable('failed')
  }
}
