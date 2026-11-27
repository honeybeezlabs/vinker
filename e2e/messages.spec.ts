// Messages between an instructor and a student, live, with the free translate action.
// Itai speaks Russian with Dana (seed), so her Hebrew message offers him a translation, and his
// Russian reply offers her one. The on-device Translator API may or may not exist in this
// browser: either its button or the Google Translate link is accepted.
import { test, expect, type Page } from '@playwright/test'
import { SEED, signIn } from './helpers'

const ITAI = { email: 'itai@hege.test', name: 'איתי מזרחי' }
const translateControl = (p: Page) => p.locator('[data-testid="translate-button"], [data-testid="translate-link"]')

test('the instructor writes, the student sees it live with a translate action, and replies', async ({ page, browser }) => {
  // The student waits in their thread.
  await signIn(page, ITAI.email)
  await expect(page).toHaveURL(/\/s$/)
  await page.getByTestId('home-messages').click()
  await expect(page).toHaveURL(/\/s\/messages$/)
  await expect(page.getByText('עוד אין הודעות').first()).toBeVisible()

  // The instructor opens Itai's file and writes from the messages tab.
  const instructor = await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem' })
  const ip = await instructor.newPage()
  await signIn(ip, SEED.instructor.email)
  await expect(ip).toHaveURL(/\/i$/)
  await ip.goto('/i/students')
  await ip.getByTestId('student-row').filter({ hasText: ITAI.name }).click()
  await ip.getByRole('tab', { name: /הודעות/ }).click()
  const hello = `נתראה מחר בשמונה ליד הבית ${Date.now() % 1000}`
  await ip.getByTestId('message-input').fill(hello)
  await ip.getByTestId('message-send').click()
  await expect(ip.getByTestId('message-mine').filter({ hasText: hello })).toBeVisible()

  // It lands on the student's screen without a reload, with a way to read it in Russian.
  const incoming = page.getByTestId('message-theirs').filter({ hasText: hello })
  await expect(incoming).toBeVisible()
  const control = translateControl(incoming)
  await expect(control).toBeVisible()
  if ((await control.getAttribute('data-testid')) === 'translate-link') {
    const href = new URL((await control.getAttribute('href'))!)
    expect(href.host).toBe('translate.google.com')
    expect(href.searchParams.get('tl')).toBe('ru')
    expect(href.searchParams.get('text')).toBe(hello)
    await expect(control).toContainText('Google Translate')
  }

  // The student answers; the instructor sees it live, also with a translate action.
  await page.getByTestId('message-input').fill('Хорошо, спасибо! До завтра.')
  await page.getByTestId('message-send').click()
  await expect(page.getByTestId('message-mine').filter({ hasText: 'Хорошо, спасибо' })).toBeVisible()
  const reply = ip.getByTestId('message-theirs').filter({ hasText: 'Хорошо, спасибо' })
  await expect(reply).toBeVisible()
  await expect(translateControl(reply)).toBeVisible()
  // Read on her side, so the student's last message shows as read.
  await expect(page.getByTestId('message-mine').last()).toContainText('נקרא')
  await instructor.close()
})

test('the instructor sets a spoken language and a restriction, and the file shows them', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/students')
  // Noa is seeded with glasses.
  await page.getByTestId('student-row').filter({ hasText: SEED.student.name }).click()
  await expect(page.getByTestId('student-restrictions')).toContainText('משקפיים')
  await page.goto('/i/students')
  await page.getByTestId('student-row').filter({ hasText: SEED.student2.name }).click()
  await page.getByRole('button', { name: 'עריכה' }).click()
  await page.getByTestId('student-spoken').selectOption('ar')
  await page.getByTestId('student-restriction-chips').getByRole('button', { name: 'אוטומט בלבד' }).click()
  await page.getByRole('button', { name: 'שמירה' }).click()
  await expect(page.getByTestId('student-restrictions')).toContainText('אוטומט בלבד')
  await expect(page.getByTestId('overview-restrictions')).toContainText('אוטומט בלבד')
  await expect(page.getByText('ערבית').first()).toBeVisible()
})
