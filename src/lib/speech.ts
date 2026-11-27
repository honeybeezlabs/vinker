// Read-aloud (speechSynthesis) and listening (SpeechRecognition) with the app's three languages.
// Both are optional browser features: callers hide or replace the UI when they are missing.
import type { Locale } from '@/i18n'

/** BCP-47 tags for each app language, for both speaking and listening. */
export const SPEECH_LANG: Record<Locale, string> = { he: 'he-IL', ar: 'ar', ru: 'ru-RU' }

export const canSpeak = () =>
  typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function'

function voiceFor(lang: string): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices()
  const base = lang.split('-')[0]!.toLowerCase()
  return voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase())
    ?? voices.find((v) => v.lang.toLowerCase().startsWith(base))
    ?? null
}

/** Say `text` in `lang`, interrupting anything already being said. False when unsupported. */
export function speak(text: string, lang: string, onEnd?: () => void): boolean {
  if (!canSpeak() || !text.trim()) return false
  const synth = window.speechSynthesis
  synth.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = lang
  const v = voiceFor(lang)
  if (v) u.voice = v
  u.onend = () => onEnd?.()
  u.onerror = () => onEnd?.()
  synth.speak(u)
  return true
}

export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel()
}

// The Web Speech recognition API is not in TypeScript's DOM lib; this is the part we use.
export interface RecognitionAlternative { transcript: string; confidence: number }
export interface RecognitionResult { isFinal: boolean; length: number; [i: number]: RecognitionAlternative }
export interface RecognitionEvent { resultIndex: number; results: { length: number; [i: number]: RecognitionResult } }
export interface Recognition {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  start(): void
  stop(): void
  abort(): void
  onresult: ((e: RecognitionEvent) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}
type RecognitionCtor = new () => Recognition

/** The browser's SpeechRecognition (or the webkit-prefixed one), or null (e.g. Firefox). */
export function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}
