// The home screen's road to the test must agree with the progress screen: both come from the
// server's answer, which knows the licence class minimum (Gal: A1 holding A2, so 8, not the car's 28).
import { test, expect } from '@playwright/test'
import { signIn } from './helpers'

test('a motorcycle student sees the same minimum on home and on progress', async ({ page }) => {
  await signIn(page, 'gal@hege.test')
  await expect(page).toHaveURL(/\/s$/)
  const homeGauge = page.getByTestId('home-road').locator('[role=img][aria-label]').first()
  await expect(homeGauge).toBeVisible()
  const home = await homeGauge.getAttribute('aria-label')
  await page.goto('/s/progress')
  const progressGauge = page.locator('main [role=img][aria-label]').first()
  await expect(progressGauge).toBeVisible()
  expect(await progressGauge.getAttribute('aria-label')).toBe(home)
  expect(home).toMatch(/\b8\b/)
  expect(home).not.toMatch(/\b28\b/)
})
