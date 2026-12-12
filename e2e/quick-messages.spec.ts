// One-tap messages: Dana sends Omer a payment request from his file (he owes ₪360 in the seed),
// and he reads it in his messages. Then automatic reminders: the settings card saves its lead time.
import { test, expect } from '@playwright/test'
import { SEED, signIn } from './helpers'

test('a payment request from the student file reaches the student in the app', async ({ page, browser }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/students')
  await page.getByTestId('student-row').filter({ hasText: SEED.student2.name }).click()

  // The debt makes the payment request the chosen template, with the amount in the text.
  await page.getByTestId('quick-message-open').click()
  const sheet = page.getByTestId('quick-sheet')
  await expect(sheet.getByTestId('quick-template-payment')).toHaveAttribute('aria-pressed', 'true')
  const text = sheet.getByTestId('quick-text')
  await expect(text).toHaveValue(/360/)
  await expect(text).toHaveValue(/^היי עומר,/)

  // Make this run's message easy to find, then send it in the app.
  const marker = `#${Date.now() % 100000}`
  await text.fill(`${await text.inputValue()} ${marker}`)
  await sheet.getByTestId('quick-send-app').click()
  await expect(sheet.getByTestId('quick-success')).toBeVisible()
  await expect(sheet.getByTestId('quick-success')).toContainText('נשלחה לעומר')
  await sheet.getByTestId('quick-done').click()
  await expect(sheet).toHaveCount(0)

  // Omer sees it in his thread.
  const student = await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem' })
  const sp = await student.newPage()
  await signIn(sp, SEED.student2.email)
  await expect(sp).toHaveURL(/\/s$/)
  await sp.goto('/s/messages')
  const incoming = sp.getByTestId('message-theirs').filter({ hasText: marker })
  await expect(incoming).toBeVisible()
  await expect(incoming).toContainText('360')
  await student.close()
})

test('the automatic reminders card saves the lead time and turns off and on', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/settings/messages')
  const card = page.getByTestId('auto-reminders-card')
  await card.scrollIntoViewIfNeeded()
  // Dana is seeded with reminders a day before.
  await expect(card.getByTestId('auto-reminders-toggle')).toHaveAttribute('aria-checked', 'true')
  await expect(card.getByTestId('auto-reminders-hours-24')).toHaveAttribute('aria-pressed', 'true')
  await expect(card.getByTestId('auto-reminders-preview')).toContainText('תזכורת: יש לך שיעור מחר בשעה 11:40')

  await card.getByTestId('auto-reminders-hours-12').click()
  await expect(page.getByText('נשמר').first()).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('auto-reminders-hours-12')).toHaveAttribute('aria-pressed', 'true')

  // Off, then on again with the same lead time.
  await page.getByTestId('auto-reminders-toggle').click()
  await expect(page.getByTestId('auto-reminders-toggle')).toHaveAttribute('aria-checked', 'false')
  await expect(page.getByTestId('auto-reminders-hours-12')).toHaveCount(0)
  await expect(page.getByText('התזכורות האוטומטיות כובו').first()).toBeVisible()
  await page.getByTestId('auto-reminders-toggle').click()
  await expect(page.getByTestId('auto-reminders-hours-12')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('התזכורות האוטומטיות הופעלו').first()).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('auto-reminders-hours-12')).toHaveAttribute('aria-pressed', 'true')

  // The full list, and back to the seed's day before.
  await page.getByTestId('auto-reminders-select').selectOption('24')
  await expect(page.getByTestId('auto-reminders-hours-24')).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(page.getByTestId('auto-reminders-hours-24')).toHaveAttribute('aria-pressed', 'true')
})
