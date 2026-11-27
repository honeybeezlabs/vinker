// Client error capture for the pilot: window errors, unhandled promise rejections and Vue errors go
// to `client_errors` while someone is signed in.
//
//  * Only what is needed to fix the bug leaves the device: the message, the stack, the URL PATH
//    (no query string and no hash: Supabase puts auth tokens in the hash, invites put them in the path),
//    the app version and the browser's user agent. Emails, long digit runs (phones, ID numbers) and
//    JWT-looking tokens are blanked inside the message and the stack as well.
//  * The same error is sent once per session (in memory), and at most MAX_REPORTS per session.
//    The database also drops anything past 30 per user per hour.
//  * The reporter never throws and never rejects: a broken reporter must not become the next error.
import type { App } from 'vue'

export const MAX_REPORTS = 25
const LIMITS = { message: 2000, stack: 8000, url: 500, agent: 400 } as const

export interface ErrorReport {
  message: string
  stack: string | null
  url: string
  app_version: string | null
  user_agent: string | null
}

// ---- scrubbing (pure) -------------------------------------------------------

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi
const JWT = /\beyJ[\w-]{4,}\.[\w-]{4,}\.[\w-]*/g
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g
// Nine digits or more, with the usual separators: phone numbers and ID numbers, not line:column.
const DIGITS = /\+?\d(?:[\s-]?\d){8,}/g
const BEARER = /\b(bearer|apikey|token|access_token|refresh_token)([\s:=]+)[\w.-]{8,}/gi
// Path segments that carry a secret (an invitation or a school invite token).
const SECRET_PATHS = /^\/(join|school)\/[^/]+/

/** A URL reduced to its path: no origin, no query, no hash; secret and record ids replaced. */
export function scrubUrl(input: string | null | undefined): string {
  if (!input) return ''
  let path = String(input)
  try {
    path = new URL(path, 'http://x.invalid').pathname
  } catch {
    path = path.split(/[?#]/)[0] ?? ''
  }
  path = path.replace(SECRET_PATHS, '/$1/:token').replace(UUID, ':id')
  return path.slice(0, LIMITS.url)
}

/** Free text (a message or a stack): URLs lose their query and hash, personal details are blanked. */
export function scrubText(input: string | null | undefined, max: number = LIMITS.message): string {
  if (!input) return ''
  return String(input)
    // Query strings and hashes inside any URL-ish token, e.g. "https://host/a.js?t=123:4:5" → "https://host/a.js:4:5".
    .replace(/(https?:\/\/[^\s?#)'"]*)[?#][^\s:)'"]*/g, '$1')
    .replace(/(\/[\w./-]*)[?#][\w=&%.-]+/g, '$1')
    .replace(JWT, '[token]')
    .replace(BEARER, '$1$2[token]')
    .replace(EMAIL, '[email]')
    .replace(DIGITS, '[number]')
    .slice(0, max)
}

/** What makes two reports "the same error": the message and the first stack frame. */
export function fingerprint(message: string, stack: string | null): string {
  const frame = (stack ?? '').split('\n').map((l) => l.trim()).find((l) => /^at |@|:\d+:\d+/.test(l)) ?? ''
  return `${message.slice(0, 300)}|${frame.slice(0, 300)}`
}

/** Pull a message and a stack out of whatever was thrown. */
export function describe(error: unknown): { message: string; stack: string | null } {
  if (error instanceof Error) return { message: `${error.name}: ${error.message}`, stack: error.stack ?? null }
  if (typeof error === 'string') return { message: error, stack: null }
  if (error && typeof error === 'object' && 'message' in error) {
    const e = error as { message: unknown; stack?: unknown }
    return { message: String(e.message), stack: typeof e.stack === 'string' ? e.stack : null }
  }
  try { return { message: JSON.stringify(error) ?? String(error), stack: null } } catch { return { message: String(error), stack: null } }
}

/** Noise that is not ours to fix. */
export function isNoise(message: string, stack: string | null): boolean {
  if (/^Script error\.?$/i.test(message.trim()) && !stack) return true // cross-origin, no detail
  return /ResizeObserver loop|AbortError|The user aborted a request/i.test(message)
}

/** The report as it would be sent, scrubbed and cut to the column limits. */
export function buildReport(error: unknown, ctx: { url: string; context?: string; appVersion?: string | null; userAgent?: string | null }): ErrorReport {
  const { message, stack } = describe(error)
  const full = ctx.context ? `${message} [${ctx.context}]` : message
  return {
    message: scrubText(full, LIMITS.message) || 'unknown error',
    stack: stack ? scrubText(stack, LIMITS.stack) : null,
    url: scrubUrl(ctx.url),
    app_version: ctx.appVersion ? ctx.appVersion.slice(0, 40) : null,
    user_agent: ctx.userAgent ? ctx.userAgent.slice(0, LIMITS.agent) : null,
  }
}

// ---- the reporter -----------------------------------------------------------

export interface ReporterDeps {
  /** The signed-in user's id, or null (nothing is sent for a visitor). */
  userId: () => Promise<string | null> | string | null
  send: (row: ErrorReport & { profile_id: string }) => Promise<unknown>
  url?: () => string
  appVersion?: string | null
  userAgent?: () => string | null
}

/** A deduplicating, never-throwing reporter. `report` resolves to true when a row was handed to `send`. */
export function createReporter(deps: ReporterDeps) {
  const seen = new Set<string>()
  let sent = 0

  async function report(error: unknown, context?: string): Promise<boolean> {
    try {
      const row = buildReport(error, {
        url: deps.url?.() ?? '',
        context,
        appVersion: deps.appVersion ?? null,
        userAgent: deps.userAgent?.() ?? null,
      })
      if (isNoise(row.message, row.stack)) return false
      const key = fingerprint(row.message, row.stack)
      if (seen.has(key) || sent >= MAX_REPORTS) return false
      const profileId = await deps.userId()
      if (!profileId) return false
      seen.add(key)
      sent++
      await deps.send({ ...row, profile_id: profileId })
      return true
    } catch {
      return false
    }
  }
  return { report, seen }
}

// ---- wiring -----------------------------------------------------------------

export const APP_VERSION: string = (import.meta.env.VITE_APP_VERSION as string | undefined) || 'dev'

let installed = false

/** Install once, before mount. Safe to call in any environment. */
export function installErrorReporting(app: App) {
  if (installed || typeof window === 'undefined') return
  installed = true
  const reporter = createReporter({
    userId: async () => {
      const { supabase } = await import('./supabase')
      const { data } = await supabase.auth.getSession()
      return data.session?.user.id ?? null
    },
    send: async (row) => {
      const { supabase } = await import('./supabase')
      // Insert only: the table is write-only for the app, so never ask for the row back.
      await supabase.from('client_errors').insert(row)
    },
    url: () => window.location.pathname,
    appVersion: APP_VERSION,
    userAgent: () => navigator.userAgent,
  })
  const fire = (error: unknown, context?: string) => { void reporter.report(error, context).catch(() => false) }

  window.addEventListener('error', (e) => {
    try { fire(e.error ?? e.message, 'window') } catch { /* never */ }
  })
  window.addEventListener('unhandledrejection', (e) => {
    try { fire(e.reason, 'promise') } catch { /* never */ }
  })
  const previous = app.config.errorHandler
  app.config.errorHandler = (err, instance, info) => {
    // A custom handler silences Vue's own console output; keep it visible for developers.
    console.error(err)
    try { fire(err, `vue: ${info}`) } catch { /* never */ }
    try { previous?.(err, instance, info) } catch { /* never */ }
  }
}
