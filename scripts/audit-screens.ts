// Layout audit: every screen at three phone widths. Flags horizontal page overflow, elements past
// the screen edge (outside intended scrollers), clipped text in buttons/chips/tags/headings, and
// console errors or Vue warnings. Writes /tmp/hege-audit.json.
import { test, expect, type Page } from '@playwright/test'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { SEED, signIn } from '../e2e/helpers'

const NOA = '00000000-0000-4000-8000-000000000120'
const YARIS = '00000000-0000-4000-8000-000000000201'
const WIDTHS = [360, 390, 430]
const findings: Array<Record<string, unknown>> = []

async function audit(page: Page, label: string) {
  await expect(page.locator('.skeleton')).toHaveCount(0, { timeout: 10_000 })
  // A route or sheet transition caught mid-slide is not a layout: wait until none is running.
  await expect(page.locator('[class*="-enter-active"], [class*="-leave-active"]')).toHaveCount(0, { timeout: 10_000 })
  await page.waitForTimeout(900)
  const result = await page.evaluate(() => {
    const vw = window.innerWidth
    const out: Array<Record<string, unknown>> = []
    const describe = (el: Element) => `${el.tagName.toLowerCase()}.${String((el as HTMLElement).className).split(' ').slice(0, 4).join('.')} "${(el.textContent ?? '').trim().slice(0, 40)}"`
    // A real scroller (auto/scroll) is allowed to hold wide content; a clipping box (hidden/clip) is not.
    const container = (el: Element): { scroller: boolean; box: DOMRect | null } => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX
        if (ox === 'auto' || ox === 'scroll') return { scroller: true, box: null }
        if (ox === 'hidden' || ox === 'clip') return { scroller: false, box: p.getBoundingClientRect() }
      }
      return { scroller: false, box: null }
    }
    const hasText = (el: Element) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent ?? '').trim())
    if (document.documentElement.scrollWidth > vw + 1) out.push({ kind: 'page-overflow', width: document.documentElement.scrollWidth, vw })
    // A transform on the page shell keeps every box the same size, so the checks below cannot see it
    // (a stray [dir=rtl]{transform:scaleX(-1)} once mirrored every Hebrew screen).
    for (const el of [document.documentElement, document.body, document.getElementById('app')]) {
      const tf = el ? getComputedStyle(el).transform : 'none'
      if (tf && tf !== 'none') out.push({ kind: 'page-transform', el: el!.tagName.toLowerCase(), transform: tf })
    }
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height) continue
      const cs = getComputedStyle(el)
      if (cs.visibility === 'hidden' || cs.opacity === '0') continue
      if (el.closest('.sr-only, [aria-hidden="true"].hp')) continue // visually hidden on purpose (screen-reader text, the bot trap)
      if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue
      const { scroller, box } = container(el)
      if (scroller) continue
      // Inside a clipping box that is itself on screen, the overhang is cut off, not off-screen
      // (the photo editor's image is larger than its frame on purpose).
      const clippedOnScreen = !!box && box.left >= -1 && box.right <= vw + 1
      if (cs.position !== 'fixed' && !clippedOnScreen && (r.right > vw + 1 || r.left < -1)) out.push({ kind: 'off-screen', el: describe(el), left: Math.round(r.left), right: Math.round(r.right) })
      if (box && hasText(el) && (r.right > box.right + 1 || r.left < box.left - 1)) out.push({ kind: 'cut-by-container', el: describe(el) })
      // Text wider than its own box: single-line text that no longer fits.
      if (hasText(el) && el.scrollWidth > el.clientWidth + 1 && cs.display !== 'inline' && !el.classList.contains('clamp-2')) out.push({ kind: 'text-overflow', el: describe(el), scroll: el.scrollWidth, client: el.clientWidth })
    }
    // A select's chosen text is not a text node, so the checks above cannot see it clipped.
    const ctx = document.createElement('canvas').getContext('2d')!
    for (const sel of Array.from(document.querySelectorAll('select'))) {
      const r = sel.getBoundingClientRect()
      if (!r.width) continue
      const cs = getComputedStyle(sel)
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
      // The widest option, not just the chosen one: any of them may be picked.
      const text = Array.from(sel.options).map((o) => o.text).reduce((w, x) => (ctx.measureText(x).width > ctx.measureText(w).width ? x : w), '')
      const avail = sel.clientWidth - parseFloat(cs.paddingInlineStart || cs.paddingLeft) - parseFloat(cs.paddingInlineEnd || cs.paddingRight)
      const need = ctx.measureText(text).width
      if (need > avail + 1) out.push({ kind: 'select-clipped', el: `select "${text.slice(0, 40)}"`, scroll: Math.ceil(need), client: Math.floor(avail) })
    }
    return out
  })
  // Report each problem once per screen, not once per nested child.
  const seen = new Set<string>()
  for (const f of result) {
    const key = `${f.kind}|${f.el ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    findings.push({ screen: label, width: page.viewportSize()?.width, ...f })
  }
}

test('the audit catches a planted problem', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/auth')
  await page.evaluate(() => {
    const card = document.createElement('div'); card.style.cssText = 'width:200px;overflow:hidden'
    card.innerHTML = '<p style="white-space:nowrap;width:400px">טקסט ארוך מאוד שנחתך בתוך כרטיס צר מדי בשביל לבדוק</p><span class="tag" style="width:30px;display:inline-block;white-space:nowrap">תגית ארוכה</span>'
    ;(document.querySelector('main') ?? document.getElementById('app')!).prepend(card)
  })
  const before = findings.length
  await audit(page, 'planted')
  const planted = findings.splice(before)
  expect(planted.some((f) => f.kind === 'cut-by-container')).toBe(true)
  expect(planted.some((f) => f.kind === 'text-overflow')).toBe(true)
})

// Labels differ per language, so buttons are found by the Hebrew text's translation key.
type Tree = { [k: string]: string | Tree }
const catalog = (l: string) => Object.fromEntries(readdirSync(`src/i18n/${l}`).map((f) => [f.replace('.json', ''), JSON.parse(readFileSync(`src/i18n/${l}/${f}`, 'utf8')) as Tree]))
const HE = catalog('he')
const CATALOGS: Record<string, Record<string, Tree>> = { he: HE, ar: catalog('ar'), ru: catalog('ru') }
function keyOf(text: string): string[] | null {
  const walk = (n: Tree, path: string[]): string[] | null => {
    for (const [k, v] of Object.entries(n)) {
      if (typeof v === 'string') { if (v === text) return [...path, k] } else { const r = walk(v, [...path, k]); if (r) return r }
    }
    return null
  }
  for (const [ns, tree] of Object.entries(HE)) { const r = walk(tree, [ns]); if (r) return r }
  return null
}
/** The same UI text in another language (falls back to the Hebrew). */
function tr(locale: string, heText: string): string {
  const path = keyOf(heText)
  if (!path) return heText
  let n: string | Tree | undefined = CATALOGS[locale]
  for (const p of path) n = typeof n === 'object' ? n[p] : undefined
  return typeof n === 'string' ? n : heText
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

async function useLanguage(page: Page, locale: string, settingsPath: string) {
  await page.goto(settingsPath)
  await page.getByTestId(`locale-${locale}`).click()
  await expect(page.locator('html')).toHaveAttribute('lang', locale)
}

// The welcome tour: every stop's card, over the real screen it lives on.
async function auditTour(page: Page, from: string, L: (label: string) => string) {
  await page.goto(from); await page.getByTestId('tour-entry').click()
  for (let step = 1; ; step++) {
    await page.getByTestId('tour-count').filter({ hasText: new RegExp(`^${step}\\D`) }).waitFor()
    await audit(page, L(`tour:${step}`))
    if (await page.getByTestId('tour-skip').count() === 0) break
    await page.getByTestId('tour-next').click()
  }
  await page.getByTestId('tour-next').click()
  await expect(page.getByTestId('tour')).toHaveCount(0)
}

for (const locale of ['he', 'ar', 'ru']) {
  for (const width of WIDTHS) {
    test(`instructor ${locale} @${width}`, async ({ page }) => {
      test.setTimeout(240_000)
      await page.setViewportSize({ width, height: 860 })
      const logs: string[] = []
      page.on('console', (m) => { if (m.type() === 'error' || /Vue warn/.test(m.text())) logs.push(m.text().slice(0, 160)) })
      await signIn(page, SEED.instructor.email)
      await expect(page).toHaveURL(/\/i$/)
      if (locale !== 'he') await useLanguage(page, locale, '/i/settings/app')
      const L = (label: string) => `${locale}:${label}`
      const screens: Array<[string, string]> = [
        ['dashboard', '/i'], ['calendar', '/i/calendar'], ['students', '/i/students'],
        ...['overview', 'lessons', 'skills', 'test', 'money', 'docs', 'notes'].map((t) => [`student:${t}`, `/i/students/${NOA}?tab=${t}`] as [string, string]),
        ['tests', '/i/tests'], ['more', '/i/more'], ['vehicles', '/i/vehicles'], ['vehicle', `/i/vehicles/${YARIS}`],
        ['finance', '/i/finance'], ['reports', '/i/reports'], ['settings', '/i/settings'], ...['profile', 'prices', 'booking', 'curriculum', 'messages', 'page', 'app', 'privacy'].map((x) => [`settings-${x}`, `/i/settings/${x}`] as [string, string]), ['page-builder', '/i/page'], ['notifications', '/i/notifications'],
        ['school', '/i/school'], ['team', '/i/team'],
      ]
      for (const [label, path] of screens) { await page.goto(path); await audit(page, L(label)) }
      await page.goto('/i/calendar'); await page.getByRole('tab', { name: tr(locale, 'שבוע') }).click(); await audit(page, L('calendar:week'))
      await page.getByRole('tab', { name: tr(locale, 'יום') }).click()
      await page.getByRole('button', { name: tr(locale, 'שיעור חדש') }).first().click(); await audit(page, L('sheet:lesson')); await page.keyboard.press('Escape')
      await page.goto('/i/finance'); await page.getByRole('button', { name: tr(locale, 'רישום תשלום') }).first().click(); await audit(page, L('sheet:payment')); await page.keyboard.press('Escape')
      await page.goto('/i/vehicles'); await page.getByRole('button', { name: tr(locale, 'רכב חדש') }).first().click(); await audit(page, L('sheet:vehicle')); await page.keyboard.press('Escape')
      await page.goto('/i/students'); await page.getByRole('button', { name: tr(locale, 'הוספת תלמיד') }).first().click(); await audit(page, L('sheet:student')); await page.keyboard.press('Escape')
      await page.goto('/i/tests'); await page.getByRole('tab', { name: new RegExp(esc(tr(locale, 'רשימת הטסטים'))) }).click(); await audit(page, L('tests:list'))
      await page.goto('/i/students'); await page.getByTestId('import-open').click(); await audit(page, L('sheet:import')); await page.keyboard.press('Escape')
      await page.goto('/i/more'); await page.getByTestId('feedback-entry').click(); await audit(page, L('sheet:feedback')); await page.keyboard.press('Escape')
      await auditTour(page, '/i/settings/app', L)
      if (locale !== 'he') await useLanguage(page, 'he', '/i/settings/app')
      for (const l of logs) findings.push({ screen: L('console'), width, kind: 'console', el: l })
    })

    test(`student ${locale} @${width}`, async ({ page }) => {
      test.setTimeout(240_000)
      await page.setViewportSize({ width, height: 860 })
      const logs: string[] = []
      page.on('console', (m) => { if (m.type() === 'error' || /Vue warn/.test(m.text())) logs.push(m.text().slice(0, 160)) })
      const L = (label: string) => `${locale}:${label}`
      // Signed out, the device language is what the app shows.
      await page.goto('/auth'); await page.evaluate((l) => localStorage.setItem('hege:locale', l), locale)
      await page.goto('/auth'); await page.waitForTimeout(3200); await audit(page, L('auth'))
      await page.goto('/auth?mode=signup&role=instructor'); await audit(page, L('signup'))
      await page.goto('/join/demo-invite-yael-token'); await page.waitForTimeout(1500); await audit(page, L('join'))
      await page.goto('/school/demo-school-invite'); await page.waitForTimeout(800); await audit(page, L('join-school'))
      for (const [label, path] of [['public-page', '/dana-levi'], ['privacy', '/privacy'], ['terms', '/terms'], ['accessibility', '/accessibility']] as const) { await page.goto(path); await page.waitForTimeout(900); await audit(page, L(label)) }
      await page.evaluate(() => localStorage.setItem('hege:locale', 'he'))
      await signIn(page, SEED.student.email)
      await expect(page).toHaveURL(/\/s$/)
      if (locale !== 'he') await useLanguage(page, locale, '/s/me/app')
      for (const [label, path] of [['s:home', '/s'], ['s:book', '/s/book'], ['s:lessons', '/s/lessons'], ['s:progress', '/s/progress'], ['s:theory', '/s/theory'],
        ['s:documents', '/s/documents'], ['s:me', '/s/me'], ['s:me-profile', '/s/me/profile'], ['s:me-app', '/s/me/app'], ['s:me-privacy', '/s/me/privacy'], ['s:notifications', '/s/notifications']] as const) {
        await page.goto(path); await audit(page, L(label))
      }
      await page.goto('/s/progress')
      for (const tab of ['מטרות לימוד', 'סיכומים']) { await page.getByRole('tab', { name: new RegExp(esc(tr(locale, tab))) }).click(); await audit(page, L(`s:progress:${tab}`)) }
      await page.goto('/s/theory'); await page.getByRole('button', { name: tr(locale, 'התחלת תרגול') }).click(); await audit(page, L('s:theory:round'))
      await page.goto('/s/documents'); await page.locator('a[href^="/s/sign/"]').first().click(); await audit(page, L('s:sign'))
      // The photo editor, over a wide image.
      await page.goto('/s/me/profile')
      const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 500; const x = c.getContext('2d')!; x.fillStyle = '#2f6bff'; x.fillRect(0, 0, 900, 500); return c.toDataURL('image/png').split(',')[1]! })
      await page.getByTestId('my-photo-input').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
      await page.getByTestId('photo-crop').waitFor(); await audit(page, L('s:photo-crop')); await page.keyboard.press('Escape')
      await auditTour(page, '/s/me/app', L)
      if (locale !== 'he') await useLanguage(page, 'he', '/s/me/app')
      for (const l of logs) findings.push({ screen: L('console'), width, kind: 'console', el: l })
    })
  }
}

test.afterAll(() => writeFileSync('/tmp/hege-audit.json', JSON.stringify(findings, null, 1)))
