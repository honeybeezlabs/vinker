// The instructor's business number in settings: a wrong check digit is caught before saving, a
// valid one is kept (nine digits) and marked as visible to them only, and clearing removes it.
import { test, expect } from '@playwright/test'
import { SEED, signIn } from './helpers'

test('an instructor saves a business number; a wrong one is refused; clearing removes it', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/settings/profile')
  const field = page.getByTestId('business-id')
  const input = field.locator('input')
  const save = page.locator('section', { has: field }).getByRole('button', { name: 'שמירה' })

  // Start from no number (a previous run may have left one).
  await expect(page.locator('.skeleton')).toHaveCount(0)
  if (await input.inputValue()) {
    const cleared = page.waitForResponse((r) => r.url().includes('/rest/v1/instructor_business') && r.request().method() === 'DELETE')
    await input.fill(''); await save.click(); await cleared
  }

  await input.fill('208854332')
  await save.click()
  await expect(field).toContainText('המספר לא תקין')

  await input.fill('20885 4331')
  await expect(field).not.toContainText('נשמר') // typed, not saved yet: the plain hint
  const saved = page.waitForResponse((r) => r.url().includes('/rest/v1/instructor_business') && r.request().method() === 'POST')
  await save.click()
  expect((await saved).status()).toBe(201)
  await page.reload()
  await expect(input).toHaveValue('208854331')
  await expect(field).toContainText('נשמר. גלוי רק לך.')

  await input.fill('')
  const removed = page.waitForResponse((r) => r.url().includes('/rest/v1/instructor_business') && r.request().method() === 'DELETE')
  await save.click()
  await removed
  await page.reload()
  await expect(input).toHaveValue('')
})
