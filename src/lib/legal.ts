// The one place the terms and privacy policy are versioned. Bump TERMS_VERSION whenever either
// document changes in substance: everyone who accepted an older version sees the consent banner again.
export const TERMS_VERSION = '2026-11-27'

/** Accepted at sign-up but not yet recorded (the account was waiting for its email confirmation). */
const PENDING_KEY = 'hege:terms-pending'

export function rememberPendingTerms(version: string = TERMS_VERSION) {
  try { localStorage.setItem(PENDING_KEY, version) } catch { /* private mode */ }
}
export function takePendingTerms(): string | null {
  try {
    const v = localStorage.getItem(PENDING_KEY)
    if (v) localStorage.removeItem(PENDING_KEY)
    return v
  } catch { return null }
}

/** The days the operator allows itself to finish a deletion request (stated in the privacy policy). */
export const DELETION_DAYS = 30
