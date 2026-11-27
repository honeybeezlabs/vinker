// The opening screens (sign-in, sign-up, invite, instructor onboarding) in every language at
// two phone widths: `npx playwright test -c playwright.screens.config.ts scripts/opening-screens.ts`.
// PNGs land in /tmp/hege-shots/opening-*.png.
import { test, expect, type Page } from '@playwright/test'
import { PASSWORD, unique } from '../e2e/helpers'

const OUT = '/tmp/hege-shots'
const LOCALES = ['he', 'ar', 'ru'] as const
const WIDTHS = [
  { w: 360, h: 640 },
  { w: 430, h: 932 },
] as const

const shot = (page: Page, name: string, fullPage = true) =>
  page.screenshot({ path: `${OUT}/opening-${name}.png`, fullPage, animations: 'disabled' })

async function open(page: Page, locale: string, path: string) {
  await page.evaluate((l) => {
    localStorage.setItem('hege:locale', l)
    localStorage.removeItem('hege:pending-invite')
  }, locale)
  await page.goto(path)
}

test('entrance mid-flight', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/auth')
  await open(page, 'he', '/auth')
  await page.waitForTimeout(1050)
  await page.screenshot({ path: `${OUT}/opening-motion-mid.png` })
})

// The signature moment: the mark lands (~2.4s) and its blinker signals; the board answers each blink.
test('entrance blink', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/auth')
  await open(page, 'he', '/auth')
  const t0 = Date.now()
  const at = async (ms: number, name: string) => {
    await page.waitForTimeout(Math.max(0, ms - (Date.now() - t0)))
    await page.screenshot({ path: `${OUT}/opening-motion-${name}.png`, clip: { x: 0, y: 0, width: 360, height: 220 } })
  }
  await at(2250, 'unlit')
  await at(2600, 'blink-on')
  await at(2950, 'blink-off')
  await at(4800, 'rest')
})

for (const { w, h } of WIDTHS) {
  test(`auth and invite at ${w}`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: w, height: h })
    await page.goto('/auth')
    for (const l of LOCALES) {
      const tag = `${l}-${w}`
      await open(page, l, '/auth')
      await page.waitForTimeout(300)
      await shot(page, `signin-${tag}`, false) // the fold, as a phone shows it
      await open(page, l, '/auth?mode=signup')
      await page.waitForTimeout(300)
      await shot(page, `choose-${tag}`)
      await open(page, l, '/auth?mode=signup&role=student')
      await page.waitForTimeout(300)
      await shot(page, `student-${tag}`)
      await open(page, l, '/auth?mode=signup&role=instructor')
      await page.waitForTimeout(300)
      await shot(page, `instructor-${tag}`)
      await open(page, l, '/join/demo-invite-yael-token')
      await expect(page.locator('main .btn-plate')).toBeVisible()
      await page.waitForTimeout(300)
      await shot(page, `join-${tag}`)
      await open(page, l, '/join/not-a-real-token')
      await expect(page.locator('main .btn-secondary')).toBeVisible()
      await shot(page, `join-invalid-${tag}`)
    }
  })
}

// Onboarding needs a fresh account with no role yet: sign one up, then walk the steps (not finish).
test('onboarding', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/auth')
  await open(page, 'he', '/auth?mode=signup&role=instructor')
  await page.getByLabel('שם מלא').fill('ונדה מעצבת')
  await page.getByLabel('אימייל').fill(unique('wanda-shots'))
  await page.getByLabel('סיסמה').fill(PASSWORD)
  await page.getByRole('button', { name: 'יצירת חשבון' }).click()
  await expect(page).toHaveURL(/\/onboarding/)

  // The account's saved language wins over localStorage once signed in; show each language anyway.
  let want: string = 'he'
  await page.route('**/rest/v1/profiles*', async (route) => {
    const res = await route.fetch()
    const body = await res.json().catch(() => null)
    const patch = (p: Record<string, unknown>) => ({ ...p, locale: want })
    await route.fulfill({ response: res, json: Array.isArray(body) ? body.map(patch) : body && typeof body === 'object' ? patch(body) : body })
  })
  for (const { w, h } of WIDTHS) {
    await page.setViewportSize({ width: w, height: h })
    for (const l of LOCALES) {
      const tag = `${l}-${w}`
      want = l
      await open(page, l, '/onboarding')
      await page.waitForTimeout(400)
      await shot(page, `onb1-${tag}`)
      await page.locator('.btn-primary').click()
      await page.waitForTimeout(300)
      await shot(page, `onb2-${tag}`)
      await page.locator('.class-chip', { hasText: 'A2' }).click()
      await page.waitForTimeout(400)
      await shot(page, `onb2-moto-${tag}`)
      await page.locator('.btn-primary').click()
      await page.waitForTimeout(300)
      await shot(page, `onb3-${tag}`)
    }
  }
})
