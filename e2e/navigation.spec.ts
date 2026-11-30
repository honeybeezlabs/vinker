// Back returns to the screen you came from; the screen's own parent is only the fallback for a
// screen opened cold (a link, a notification, a reload).
import { test, expect } from '@playwright/test'
import { SEED, signIn } from './helpers'

test('back returns to where you came from, not always to a fixed screen', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  // Today → team day → back lands on Today (the team screen's fixed parent is More).
  await page.getByTestId('team-day-link').click()
  await expect(page).toHaveURL(/\/i\/team$/)
  await page.getByRole('button', { name: 'חזרה' }).click()
  await expect(page).toHaveURL(/\/i$/)

  // Students → a student file → back lands on the list, two levels keep their order.
  await page.goto('/i/students')
  await page.getByTestId('student-row').first().click()
  await expect(page).toHaveURL(/\/i\/students\/[0-9a-f-]+/)
  await page.getByRole('button', { name: 'חזרה' }).click()
  await expect(page).toHaveURL(/\/i\/students$/)
})

test('a screen opened cold goes back to its parent', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/settings')
  await page.getByRole('button', { name: 'חזרה' }).click()
  await expect(page).toHaveURL(/\/i\/more$/)
})
