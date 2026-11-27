// SMS is the paid channel, so no provider is wired in yet. The account owner plugs one in here.
//
// To connect a provider (Twilio, Vonage, an Israeli gateway such as 019 / InforU, ...):
//   1. Write a class that implements `SmsProvider` below. Read its credentials from Deno.env
//      (set them with `supabase secrets set ...`), never from the code.
//   2. Return it from `smsProvider()` when its env is present.
// Until then every SMS row is marked `skipped` with last_error 'sms_not_configured', so nothing
// piles up and nothing is sent.

export interface SmsMessage {
  /** E.164, e.g. "+972521234567". */
  to: string
  text: string
  /** 'he' | 'ar' | 'ru': a provider may need it to pick the encoding (Arabic/Hebrew/Russian are UCS-2). */
  locale: string
}

export type SmsResult =
  | { ok: true; id?: string }
  /** `retry`: a passing problem (rate limit, timeout); the row stays queued for the next run. */
  | { ok: false; error: string; retry?: boolean; notConfigured?: boolean }

export interface SmsProvider {
  readonly name: string
  send(message: SmsMessage): Promise<SmsResult>
}

/** The default: reports that no provider is set up. */
export const notConfiguredProvider: SmsProvider = {
  name: 'none',
  send: () => Promise.resolve({ ok: false, error: 'sms_not_configured', notConfigured: true }),
}

/** The provider this deployment sends with. Plug a real one in here (see the note at the top). */
export function smsProvider(): SmsProvider {
  return notConfiguredProvider
}
