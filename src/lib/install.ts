// "Install the app": Chrome / Edge / Samsung hand us a beforeinstallprompt event we can fire from a
// button; iPhone and iPad have no such event, so we show the Share → Add to Home Screen steps.
// Captured as early as possible (main.ts), because the event fires once, shortly after load.
import { reactive } from 'vue'

interface InstallPromptEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

export const install = reactive({ deferred: null as InstallPromptEvent | null, installed: false })

export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true

/** 'installed' | 'prompt' (one tap) | 'ios' (show the steps) | 'none' (this browser cannot install). */
export function installMode(): 'installed' | 'prompt' | 'ios' | 'none' {
  if (install.installed || isStandalone()) return 'installed'
  if (install.deferred) return 'prompt'
  if (isIos()) return 'ios'
  return 'none'
}

export async function promptInstall(): Promise<boolean> {
  const e = install.deferred
  if (!e) return false
  await e.prompt()
  const { outcome } = await e.userChoice
  install.deferred = null
  return outcome === 'accepted'
}

export function listenForInstall(): void {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); install.deferred = e as InstallPromptEvent })
  window.addEventListener('appinstalled', () => { install.installed = true; install.deferred = null })
}

const NUDGE_KEY = 'winker:install-nudge'
/** The home-screen nudge rests for two weeks after "not now". */
export function nudgeResting(): boolean {
  try { return Number(localStorage.getItem(NUDGE_KEY) ?? 0) > Date.now() } catch { return true }
}
export function restNudge(days = 14): void {
  try { localStorage.setItem(NUDGE_KEY, String(Date.now() + days * 86_400_000)) } catch { /* private mode */ }
}
