import { test } from '@playwright/test'
test('auth', async ({ page }) => {
  await page.goto('/auth'); await page.waitForTimeout(3200)
  await page.screenshot({ path: '/tmp/hege-shots/40-auth.png' })
  await page.goto('/auth'); await page.waitForTimeout(900)
  await page.screenshot({ path: '/tmp/hege-shots/41-auth-mid.png' })
  await page.goto('/auth?mode=signup&role=instructor'); await page.waitForTimeout(3200)
  await page.screenshot({ path: '/tmp/hege-shots/42-signup.png', fullPage: true })
})
