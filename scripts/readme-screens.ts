// Screenshots for README.md: docs/screenshots/*.jpg (390×844 phone viewport, seeded accounts).
// Run against a fresh seed: npx supabase db reset && npx playwright test -c playwright.screens.config.ts scripts/readme-screens.ts
// The committed files were then resized to 780px wide (PIL, JPEG q84) to keep the repo light.
import { test, expect, type Page } from '@playwright/test'
import { SEED, signIn } from '../e2e/helpers'

const NOA = '00000000-0000-4000-8000-000000000120'
const OUT = 'docs/screenshots'
const shot = (page: Page, name: string) => page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 84 })
async function settle(page: Page, ms = 1200) {
  await expect(page.locator('.skeleton')).toHaveCount(0, { timeout: 10_000 })
  await page.waitForTimeout(ms)
}

test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 390, height: 844 }) })

test('opening and public', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/'); await page.waitForTimeout(1250); await shot(page, '01-splash')
  await page.waitForTimeout(2600); await shot(page, '02-sign-in')
  await page.goto('/t/dana-levi'); await settle(page, 2500); await shot(page, '09-join-page')
})

test('instructor', async ({ page }) => {
  test.setTimeout(180_000)
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await settle(page, 2000); await shot(page, '03-dashboard')
  await page.goto('/i/calendar'); await settle(page)
  const today = page.getByRole('option', { name: /היום/ })
  const key = await today.getAttribute('data-key')
  const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)
  await page.locator(`[data-key="${d.toISOString().slice(0, 10)}"]`).click(); await settle(page); await shot(page, '04-diary')
  await page.goto('/i/students'); await settle(page); await shot(page, '05-students')
  await page.goto(`/i/students/${NOA}`); await settle(page, 1800); await shot(page, '06-student-file')
  await page.goto(`/i/students/${NOA}?tab=test`); await settle(page); await shot(page, '07-readiness')
  await page.goto('/i/team'); await settle(page)
  await page.locator(`[data-key="${d.toISOString().slice(0, 10)}"]`).first().click(); await settle(page, 1500); await shot(page, '08-team-day')
})

test('student', async ({ page }) => {
  test.setTimeout(120_000)
  await signIn(page, SEED.student.email)
  await expect(page).toHaveURL(/\/s$/)
  await settle(page, 1800); await shot(page, '10-student-home')
  await page.goto('/s/book'); await settle(page); await shot(page, '11-booking')
  await page.goto('/s/theory'); await settle(page, 1500); await shot(page, '12-theory')
})

test('languages', async ({ page }) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => localStorage.setItem('hege:locale', 'ru'))
  await page.goto('/t/dana-levi?lang=ru'); await settle(page, 2500); await shot(page, '13-join-page-ru')
  await page.goto('/t/dana-levi?lang=ar'); await settle(page, 2500); await shot(page, '14-join-page-ar')
})
