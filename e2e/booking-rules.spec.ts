// Seeded accounts (supabase db reset): a race on one slot, the instructor's calendar, a reschedule.
import { test, expect } from '@playwright/test'
import { SEED, pickFirstFreeSlot, signIn } from './helpers'

test('two students cannot take the same slot; the loser gets a clean message', async ({ browser }) => {
  const a = await (await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem' })).newPage()
  const b = await (await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem' })).newPage()
  await signIn(a, SEED.student.email)
  await signIn(b, SEED.student2.email)
  await expect(a).toHaveURL(/\/s$/)
  await expect(b).toHaveURL(/\/s$/)

  await a.goto('/s/book')
  await b.goto('/s/book')
  const slotA = await pickFirstFreeSlot(a)
  // B lands on the same day and picks the same time while A has not confirmed yet.
  const selectedDay = await a.getByRole('option', { selected: true }).getAttribute('data-key')
  await b.locator(`[data-key="${selectedDay}"]`).click()
  await expect(b.locator('.skeleton')).toHaveCount(0)
  await b.locator('.chip[data-slot]', { hasText: slotA }).click()

  await a.getByTestId('confirm-booking').click()
  await expect(a.getByText('השיעור נקבע')).toBeVisible()

  await b.getByTestId('confirm-booking').click()
  await expect(b.getByRole('alert')).toContainText('השעה הזו כבר נתפסה')
  // The stale chip is gone after the refresh.
  await expect(b.locator('.chip[data-slot]', { hasText: slotA })).toHaveCount(0)

  // Leave the seed bookable: A cancels when the notice rule allows it.
  await a.goto('/s/lessons')
  await a.locator('.stop', { hasText: slotA }).first().click()
  const cancel = a.getByRole('button', { name: 'ביטול השיעור' })
  if (await cancel.isVisible()) {
    await cancel.click()
    await a.getByRole('button', { name: 'כן, לבטל' }).click()
    await expect(a.getByText('השיעור בוטל')).toBeVisible()
  }
})

test('instructor sees the seeded day, the week grid, and moves a lesson', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await expect(page.getByRole('heading', { name: /דנה/ })).toBeVisible()

  await page.goto('/i/calendar')
  const todayOption = page.getByRole('option', { name: /היום/ })
  await todayOption.waitFor()
  const tomorrowKey = nextDay((await todayOption.getAttribute('data-key'))!)
  await page.locator(`[data-key="${tomorrowKey}"]`).click()
  await expect(page.locator('.stop', { hasText: SEED.student.name }).first()).toBeVisible()
  await expect(page.getByText('הפסקת צהריים').first()).toBeVisible()

  await page.getByRole('tab', { name: 'שבוע' }).click()
  await expect(page.getByRole('button', { name: /09:00/ }).first()).toBeVisible()
  await page.getByRole('tab', { name: 'יום' }).click()

  // Move Omer's lesson to the last free slot of that day and confirm it moved.
  await page.locator(`[data-key="${tomorrowKey}"]`).click()
  await page.locator('.stop', { hasText: SEED.student2.name }).click()
  await page.getByRole('button', { name: 'העברה למועד אחר' }).click()
  const dialog = page.getByRole('dialog', { name: 'העברת שיעור' })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.skeleton')).toHaveCount(0)
  // Tomorrow may have no free time left (Saturday has no working hours in the seed): walk the
  // dialog's own days until one offers a slot, and follow the lesson to that day.
  let dayKey = tomorrowKey
  if ((await dialog.locator('.chip[data-slot]').count()) === 0) {
    const days = dialog.getByRole('option')
    for (let i = 0; i < (await days.count()); i++) {
      const day = days.nth(i)
      if (await day.isDisabled()) continue
      await day.click()
      await expect(dialog.locator('.skeleton')).toHaveCount(0)
      if ((await dialog.locator('.chip[data-slot]').count()) > 0) { dayKey = (await day.getAttribute('data-key'))!; break }
    }
  }
  const target = dialog.locator('.chip[data-slot]').last()
  const targetLabel = (await target.textContent())!.trim()
  await target.click()
  await dialog.getByRole('button', { name: 'העברה' }).click()
  await expect(page.getByText('השיעור הועבר')).toBeVisible()
  await page.locator(`[data-key="${dayKey}"]`).first().click()
  await expect(page.locator('.stop', { hasText: SEED.student2.name })).toContainText(targetLabel)
})

function nextDay(key: string) {
  const d = new Date(`${key}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

test('the nearest-free-slot shortcut selects a real slot, and the student can edit their details', async ({ page }) => {
  await signIn(page, SEED.student.email)
  await expect(page).toHaveURL(/\/s$/)
  await page.getByTestId('book-cta').click()
  const nearest = page.getByTestId('nearest-slot')
  await expect(nearest).toBeVisible()
  const time = (await nearest.textContent())!.match(/\d{2}:\d{2}/)![0]
  await nearest.click()
  await expect(page.locator('.chip[data-slot][aria-pressed="true"]')).toHaveText(time)
  await expect(page.getByTestId('confirm-booking')).toContainText(time)

  await page.goto('/s/me')
  await expect(page.getByText('המורה שלך')).toBeVisible()
  await page.getByTestId('account-tile-profile').click()
  await page.getByLabel('טלפון נייד').fill('054-999-8877')
  await page.getByRole('button', { name: 'שמירת הפרטים' }).click()
  await expect(page.getByText('הפרטים נשמרו')).toBeVisible()
  await page.getByLabel('טלפון נייד').fill('054-111-1111')
  await page.getByRole('button', { name: 'שמירת הפרטים' }).click()
  await expect(page.getByText('הפרטים נשמרו').first()).toBeVisible()
})
