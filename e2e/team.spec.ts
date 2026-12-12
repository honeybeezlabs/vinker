// A school owner runs the diary of the instructor she employs, and he lives with it.
// Seed: Dana owns "בית הספר לנהיגה לוי"; Avi is her employee (motorcycles, students Gal and Shiran).
import { test, expect, type Page } from '@playwright/test'
import { SEED, signIn } from './helpers'

test.describe.configure({ mode: 'serial' })

const AVI = { email: 'avi@hege.test', name: 'אבי גולן', id: '00000000-0000-4000-8000-000000000011' }
const GAL = 'גל שושן'
const SCHOOL = 'בית הספר לנהיגה לוי'
// What the owner booked, for the employee's side to find.
const booked = { day: '', time: '' }
// The bottom dock's tabs are buttons.
const tab = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function bookFirstFreeSlot(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'קביעה ביומן' })
  await expect(dialog).toBeVisible()
  const days = dialog.getByRole('listbox', { name: 'בחירת יום' }).getByRole('option')
  await days.first().waitFor()
  const count = await days.count()
  for (let i = 0; i < count; i++) {
    const day = days.nth(i)
    if (await day.isDisabled()) continue
    await day.click()
    await expect(dialog.locator('.skeleton')).toHaveCount(0)
    if (await dialog.locator('.chip[data-slot]').count()) break
  }
  const chip = dialog.locator('.chip[data-slot]').first()
  booked.time = (await chip.textContent())!.trim()
  booked.day = (await dialog.getByRole('listbox', { name: 'בחירת יום' }).locator('[aria-selected="true"]').getAttribute('data-key'))!
  await chip.click()
  await dialog.getByRole('button', { name: /^קביעת / }).click()
  await expect(page.getByText(/נקבע ביומן/).first()).toBeVisible()
}

test('the owner switches to her employee diary, books for his student and comes back', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)

  // My diary first: Noa is mine.
  await tab(page, 'תלמידים').click()
  await expect(page.getByTestId('student-row').filter({ hasText: SEED.student.name })).toBeVisible()

  // Switch to Avi from the More menu.
  await tab(page, 'עוד').click()
  await page.getByTestId('team-switcher').click()
  await page.getByRole('dialog', { name: 'איזה יומן לנהל?' }).getByRole('option', { name: new RegExp(AVI.name) }).click()
  const banner = page.getByTestId('acting-banner')
  await expect(banner).toContainText(`מנהלים את היומן של ${AVI.name}`)

  // Avi's students, not mine.
  await tab(page, 'תלמידים').click()
  await expect(page.getByTestId('student-row').filter({ hasText: GAL })).toBeVisible()
  await expect(page.getByTestId('student-row').filter({ hasText: SEED.student.name })).toHaveCount(0)
  await expect(banner).toBeVisible()

  // Book a lesson for Gal from his file.
  await page.getByTestId('student-row').filter({ hasText: GAL }).click()
  await expect(page.getByTestId('student-card')).toContainText(GAL)
  await page.getByTestId('student-card').getByRole('button', { name: /^(שיעור|קביעת טסט)$/ }).click()
  await bookFirstFreeSlot(page)
  expect(booked.day).toMatch(/^\d{4}-\d{2}-\d{2}$/)

  // Acting survives a reload in the same tab.
  await page.reload()
  await expect(page.getByTestId('acting-banner')).toBeVisible()

  // Back to mine: Noa again, no banner.
  await page.getByTestId('acting-back').click()
  await expect(page.getByTestId('acting-banner')).toHaveCount(0)
  await expect(page).toHaveURL(/\/i$/)
  await tab(page, 'תלמידים').click()
  await expect(page.getByTestId('student-row').filter({ hasText: SEED.student.name })).toBeVisible()
  await expect(page.getByTestId('student-row').filter({ hasText: GAL })).toHaveCount(0)
})

test('the team day lists both instructors and opens a lesson in its diary', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.getByTestId('team-day-link').click()
  await expect(page).toHaveURL(/\/i\/team/)
  await expect(page.getByTestId('team-cockpit')).toBeVisible()
  const lanes = page.getByTestId('team-lane')
  await expect(lanes).toHaveCount(2)
  await expect(lanes.filter({ hasText: SEED.instructor.name })).toHaveCount(1)
  await expect(lanes.filter({ hasText: AVI.name })).toHaveCount(1)

  // The lesson the owner booked sits in Avi's lane on its day; tapping it opens Avi's diary there.
  await page.goto(`/i/team?day=${booked.day}`)
  const avi = page.locator(`[data-testid="team-lane"][data-instructor="${AVI.id}"]`)
  const lesson = avi.getByTestId('team-lesson').filter({ hasText: GAL }).filter({ hasText: booked.time })
  await expect(lesson).toBeVisible()
  await lesson.click()
  await expect(page).toHaveURL(new RegExp(`/i/calendar\\?day=${booked.day}&lesson=`))
  await expect(page.getByTestId('acting-banner')).toContainText(AVI.name)
  await expect(page.getByRole('dialog').getByText(GAL).first()).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByTestId('acting-back').click()
  await expect(page.getByTestId('acting-banner')).toHaveCount(0)
})

test('the employee sees the lesson, hears the school booked it, and cannot change his price', async ({ page }) => {
  await signIn(page, AVI.email)
  await expect(page).toHaveURL(/\/i$/)
  await expect(page.getByTestId('employed-at')).toContainText(SCHOOL)
  // An employee has no team to switch.
  await expect(page.getByTestId('team-switcher')).toHaveCount(0)

  // The bell: the school booked Gal.
  await page.goto('/i/notifications')
  await expect(page.getByText(`בית הספר קבע שיעור ל${GAL}`).first()).toBeVisible()

  // The diary on that day.
  await page.goto(`/i/calendar?day=${booked.day}`)
  await expect(page.getByText(GAL).first()).toBeVisible()
  await expect(page.getByText(booked.time).first()).toBeVisible()

  // Prices are the school's.
  await page.goto('/i/settings/prices')
  await expect(page.locator('#price-lesson')).toHaveAttribute('readonly', '')
  await expect(page.getByTestId('prices-locked')).toContainText(`נקבע על ידי ${SCHOOL}`)
})
