// vinker.honeybeez.io/<slug>: a business page. The app renders it in the browser, but link previews
// (WhatsApp, Facebook, Telegram) read the HTML only, so this fills the page's title, description and
// photo into the HTML before it goes out. Anything that is not a page passes through untouched.
import { SUPABASE_KEY, SUPABASE_URL } from './_supabase.js'

const SLUG = /^[a-z0-9][a-z0-9-]{2,39}$/
const APP = new Set(['auth', 'reset', 'privacy', 'terms', 'accessibility', 'onboarding', 'join', 'school', 'admin', 'api', 'app'])

export async function onRequestGet(ctx) {
  const res = await ctx.next()
  const slug = String(ctx.params.slug || '').toLowerCase()
  if (!SLUG.test(slug) || APP.has(slug) || !(res.headers.get('content-type') || '').includes('text/html')) return res

  let page = null
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/public_instructor_page`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${SUPABASE_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ p_slug: slug }),
      signal: AbortSignal.timeout(1500),
    })
    if (r.ok) page = await r.json()
  } catch { /* slow or down: the generic preview is fine */ }
  if (!page || typeof page !== 'object' || !page.name) return res

  const title = page.area ? `${page.name} · מורה לנהיגה · ${page.area}` : `${page.name} · מורה לנהיגה`
  const description = page.headline || `לימוד נהיגה אצל ${page.name}. משאירים פרטים ומקבלים תשובה ישירות.`
  const url = `https://${new URL(ctx.request.url).host}/${slug}`
  const image = page.photo_path ? `${SUPABASE_URL}/storage/v1/object/public/pages/${page.photo_path}` : null

  const set = (attr, key, value) => ({ element(el) { if (el.getAttribute(attr) === key) el.setAttribute('content', value) } })
  let rw = new HTMLRewriter()
    .on('title', { element(el) { el.setInnerContent(title) } })
    .on('meta[name="description"]', { element(el) { el.setAttribute('content', description) } })
    .on('meta[property="og:title"]', set('property', 'og:title', title))
    .on('meta[property="og:description"]', set('property', 'og:description', description))
    .on('meta[property="og:url"]', set('property', 'og:url', url))
    .on('head', { element(el) { el.append(`<link rel="canonical" href="${url}">`, { html: true }) } })
  if (image) rw = rw.on('meta[property="og:image"]', set('property', 'og:image', image))
  return rw.transform(res)
}
