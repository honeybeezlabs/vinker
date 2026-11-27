// Screenshots of the pilot screens for a visual review: /tmp/hege-shots/pilot-*.png
import { test, expect } from '@playwright/test'
import { SEED, signIn } from '../e2e/helpers'

test('pilot screens', async ({ page }) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 390, height: 844 })
  const shot = (name: string) => page.screenshot({ path: `/tmp/hege-shots/pilot-${name}.png`, fullPage: true })
  await page.goto('/t/dana-levi'); await page.waitForTimeout(2500); await shot('public-he')
  await page.goto('/t/dana-levi?lang=ar'); await page.waitForTimeout(2500); await shot('public-ar')
  await page.goto('/privacy'); await page.waitForTimeout(800); await shot('privacy')
  await page.evaluate(() => localStorage.setItem('hege:locale', 'he'))
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.waitForTimeout(1500); await shot('dashboard')
  await page.goto('/i/students'); await page.waitForTimeout(1200); await shot('students')
  await page.getByTestId('import-open').click(); await page.waitForTimeout(800); await shot('import')
  await page.keyboard.press('Escape')
  await page.goto('/i/settings#public-page'); await page.waitForTimeout(1500); await page.screenshot({ path: '/tmp/hege-shots/pilot-public-card.png' })
  await page.goto('/i/more'); await page.waitForTimeout(800); await shot('more')
  await page.getByTestId('feedback-entry').click(); await page.waitForTimeout(800); await shot('feedback')
})

test('sign-up with consent', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/auth?mode=signup&role=instructor'); await page.waitForTimeout(3000)
  await page.screenshot({ path: '/tmp/hege-shots/pilot-signup.png', fullPage: true })
})
