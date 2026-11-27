// When a vehicle's papers run out, and how loudly to say so.
import { t } from '@/i18n'
import { daysUntil } from './domain'
import type { Vehicle } from './supabase'

const DOC_KEYS = ['annual_test_until', 'insurance_until', 'licence_until'] as const
export type DocKey = (typeof DOC_KEYS)[number]

/** The three papers every vehicle carries. Labels read the current language on access. */
export const DOCS: ReadonlyArray<{ readonly key: DocKey; readonly label: string }> = DOC_KEYS.map((key) => ({
  key,
  get label() { return t(`vehicles.docs.${key}`) },
}))

export type DocTone = 'ok' | 'soon' | 'expired' | 'missing'
export interface DocState { key: DocKey; label: string; date: string | null; days: number | null; tone: DocTone; text: string }

function docText(days: number | null): string {
  if (days === null) return t('vehicles.docState.missing')
  if (days < 0) return t('vehicles.docState.expiredAgo', { count: -days })
  if (days === 0) return t('vehicles.docState.expiresToday')
  if (days <= 30) return t('vehicles.docState.daysLeft', { count: days })
  return t('vehicles.docState.valid')
}

export function docState(vehicle: Vehicle, today: string): DocState[] {
  return DOCS.map(({ key, label }) => {
    const date = vehicle[key]
    const days = daysUntil(date, today)
    const tone: DocTone = days === null ? 'missing' : days < 0 ? 'expired' : days <= 30 ? 'soon' : 'ok'
    return { key, label, date, days, tone, text: docText(days) }
  })
}

/** The most urgent paper on a vehicle, or null when all is well. */
export function worstDoc(vehicle: Vehicle, today: string): DocState | null {
  const order: DocTone[] = ['expired', 'soon']
  for (const tone of order) {
    const hit = docState(vehicle, today).filter((d) => d.tone === tone).sort((a, b) => (a.days ?? 0) - (b.days ?? 0))[0]
    if (hit) return hit
  }
  return null
}
