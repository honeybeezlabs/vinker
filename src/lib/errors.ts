// The database raises `hege:<code>`; the UI speaks the user's language (src/i18n/*/errors.json).
import { t, te } from '@/i18n'

const AUTH: Array<[RegExp, string]> = [
  [/invalid login credentials/i, 'invalid_credentials'],
  [/user already registered/i, 'already_registered'],
  [/password should be at least/i, 'weak_password'],
  [/email not confirmed/i, 'not_confirmed'],
  [/captcha/i, 'captcha'],
  [/rate limit|too many requests/i, 'rate_limit'],
  [/unable to validate email|invalid email/i, 'invalid_email'],
  [/failed to fetch|network|load failed/i, 'network'],
]

export function humanError(err: unknown, fallback?: string): string {
  const message = err instanceof Error ? err.message : typeof err === 'object' && err && 'message' in err ? String((err as { message: unknown }).message) : String(err ?? '')
  const code = message.match(/hege:([a-z_]+)/)?.[1]
  if (code && te(`errors.codes.${code}`)) return t(`errors.codes.${code}`)
  for (const [re, key] of AUTH) if (re.test(message)) return t(`errors.auth.${key}`)
  return fallback ?? t('errors.auth.generic')
}

export const errorCode = (err: unknown): string | null =>
  (err instanceof Error ? err.message : String(err)).match(/hege:([a-z_]+)/)?.[1] ?? null
