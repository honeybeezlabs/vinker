// Employee permissions from the owner's screen to the employee's app; the accessibility statement;
// the device panel in settings.
import { test, expect } from '@playwright/test'
import { SEED, signIn } from './helpers'

test('the owner turns money off for an employee, and the employee loses the money screens', async ({ page, browser }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/school')
  const avi = page.getByTestId('school-member').filter({ hasText: 'אבי' })
  await avi.getByTestId('member-perms').click()
  const money = page.getByTestId('perm-switch-money')
  await expect(money).toHaveAttribute('aria-checked', 'true')
  await money.click()
  await expect(money).toHaveAttribute('aria-checked', 'false')

  const ctx = await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem' })
  const emp = await ctx.newPage()
  await signIn(emp, 'avi@hege.test')
  await expect(emp).toHaveURL(/\/i$/)
  await emp.goto('/i/more')
  await expect(emp.locator('a[href="/i/finance"]')).toHaveCount(0)
  await emp.goto('/i/finance')
  await expect(emp).toHaveURL(/\/i\/more$/)
  await ctx.close()

  // Put it back for the other tests.
  await money.click()
  await expect(money).toHaveAttribute('aria-checked', 'true')
})

test('the accessibility statement is public and names HoneyBeez as the contact', async ({ page }) => {
  await page.goto('/auth')
  await page.getByTestId('footer-accessibility').click()
  await expect(page).toHaveURL(/\/accessibility$/)
  await expect(page.getByTestId('legal-accessibility')).toContainText('contact@honeybeez.io')
  await expect(page.getByTestId('legal-draft')).toHaveCount(0)
  await page.goto('/privacy')
  await expect(page.getByTestId('legal-privacy')).toContainText('HoneyBeez')
  await expect(page.getByTestId('legal-privacy')).not.toContainText('[')
})

test('settings show what this device allows', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/settings/app')
  const perms = page.getByTestId('device-permissions')
  await expect(perms).toBeVisible()
  await expect(perms.getByTestId('perm-camera')).toBeVisible()
  await expect(perms.getByTestId('perm-microphone')).toBeVisible()
  await expect(perms.getByTestId('perm-notifications')).toBeVisible()
})
