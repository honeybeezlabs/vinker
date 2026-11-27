// Web Push for Winker (וינקר). Workbox's generated service worker loads this file (vite.config.ts:
// workbox.importScripts). The send-outbox edge function sends a JSON payload {title, body, url}.

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  const title = typeof data.title === 'string' && data.title ? data.title : 'וינקר'
  const options = {
    body: typeof data.body === 'string' ? data.body : '',
    icon: '/pwa-192.png',
    badge: '/pwa-192.png',
    lang: typeof data.lang === 'string' ? data.lang : undefined,
    dir: data.lang === 'ru' ? 'ltr' : 'rtl',
    tag: typeof data.tag === 'string' ? data.tag : undefined,
    data: { url: typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/' },
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    // Reuse an open app window: bring it forward and take it to the notification's screen.
    for (const client of windows) {
      if (new URL(client.url).origin !== self.location.origin) continue
      await client.focus()
      if (client.url !== target && 'navigate' in client) await client.navigate(target).catch(() => {})
      return
    }
    await self.clients.openWindow(target)
  })())
})
