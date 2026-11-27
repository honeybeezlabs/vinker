// Web Push on this device: what the browser can do, and subscribing / unsubscribing.
// The public VAPID key comes from VITE_VAPID_PUBLIC_KEY; without it push is "not configured yet".
import { supabase } from './supabase'
import { maybe } from './api'

export const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim() ?? ''

export type PushSupport = 'ok' | 'not_configured' | 'unsupported' | 'ios_install' | 'denied'

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true

/** Why push cannot be turned on here, or 'ok'. */
export function pushSupport(): PushSupport {
  if (typeof window === 'undefined') return 'unsupported'
  if (!VAPID_PUBLIC_KEY) return 'not_configured'
  // On iPhone and iPad, Web Push exists only for a web app added to the home screen.
  if (isIos() && !isStandalone()) return 'ios_install'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  return 'ok'
}

/** VAPID keys travel base64url; pushManager wants raw bytes. */
export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

async function registration(): Promise<ServiceWorkerRegistration> {
  // The PWA plugin registers the worker at startup; wait for it, but not forever.
  const ready = navigator.serviceWorker.ready
  const timeout = new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('hege:push_unsupported')), 10_000))
  return Promise.race([ready, timeout])
}

/** This browser's current subscription, if any. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator)) return null
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

/** Is this endpoint stored for the signed-in user? (RLS shows only their own rows.) */
export async function isSubscriptionStored(endpoint: string): Promise<boolean> {
  const r = maybe(await supabase.from('push_subscriptions').select('id').eq('endpoint', endpoint).limit(1))
  return !!r?.length
}

/**
 * Ask permission and create a fresh subscription. Any old one in this browser is dropped first:
 * it may belong to someone else who used this device, and its endpoint would then be theirs.
 * Throws `hege:push_denied` when the user says no.
 */
export async function subscribePush(): Promise<PushSubscription> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('hege:push_denied')
  const reg = await registration()
  const old = await reg.pushManager.getSubscription()
  if (old) await old.unsubscribe().catch(() => false)
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) })
}

/** Drop this browser's subscription; returns the endpoint it had, so the stored row can go too. */
export async function unsubscribePush(): Promise<string | null> {
  const sub = await currentSubscription()
  if (!sub) return null
  const endpoint = sub.endpoint
  await sub.unsubscribe().catch(() => false)
  return endpoint
}
