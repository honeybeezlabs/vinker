// The pilot layer end to end: a new student finds the instructor through the public page,
// the instructor turns the request into a student; importing a pasted Excel table; sample
// data for a brand-new instructor; in-app feedback. Seeded accounts plus fresh sign-ups.
import { test, expect } from '@playwright/test'
import { SEED, signIn, signUp, unique } from './helpers'

test('a stranger asks to join through the public page, and the instructor adds them', async ({ page, browser }) => {
  // Signed out, on the instructor's public page.
  await page.goto('/t/dana-levi')
  await expect(page.getByTestId('page-name')).toContainText('דנה')
  await expect(page.getByTestId('page-classes')).toBeVisible()
  const name = `יונתן ${Date.now() % 10000}`
  await page.getByTestId('join-name').fill(name)
  await page.getByTestId('join-phone').fill(`054-${String(Date.now()).slice(-7)}`)
  await page.getByTestId('join-submit').click()
  await expect(page.getByTestId('join-sent')).toBeVisible()

  // The instructor sees it on the roster and adds them.
  const ctx = await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem' })
  const ip = await ctx.newPage()
  await signIn(ip, SEED.instructor.email)
  await expect(ip).toHaveURL(/\/i$/)
  await ip.goto('/i/students')
  const req = ip.getByTestId('join-request').filter({ hasText: name })
  await expect(req).toBeVisible()
  await req.getByTestId('join-request-add').click()
  await ip.keyboard.press('Escape')
  await expect(ip.getByTestId('student-row').filter({ hasText: name })).toBeVisible()
  await ctx.close()
})

test('pasting a table from Excel imports the students and skips the duplicate', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/students')
  await page.getByTestId('import-open').click()
  const stamp = String(Date.now()).slice(-6)
  // Header row in Hebrew, tab-separated as Excel copies it; the last row repeats Noa's phone.
  const table = [
    'שם מלא\tטלפון\tדרגה',
    `ליה ייבוא ${stamp}\t050-1${stamp}\tB`,
    `גיא ייבוא ${stamp}\t052-2${stamp}\tA1`,
    'נועה כפולה\t054-1111111\tB',
  ].join('\n')
  await page.getByTestId('import-paste').fill(table)
  await page.getByTestId('import-next').click()
  await page.getByTestId('import-to-preview').click()
  await expect(page.getByTestId('import-row')).toHaveCount(3)
  await page.getByTestId('import-run').click()
  await expect(page.getByTestId('import-result')).toBeVisible()
  await expect(page.getByTestId('import-result')).toContainText('2')
  await page.getByTestId('import-finish').click()
  await expect(page.getByTestId('student-row').filter({ hasText: `ליה ייבוא ${stamp}` })).toBeVisible()
  await expect(page.getByTestId('student-row').filter({ hasText: 'נועה כפולה' })).toHaveCount(0)
})

test('a brand-new instructor gets the first-steps card, loads sample data and clears it', async ({ page }) => {
  await page.goto('/auth?mode=signup&role=instructor')
  await signUp(page, { name: 'מורה חדשה', phone: '052-7654321', email: unique('fresh') })
  await expect(page).toHaveURL(/\/onboarding/)
  await page.getByRole('button', { name: 'המשך' }).click()
  await page.getByRole('button', { name: 'המשך' }).click()
  await page.getByRole('button', { name: 'סיום והזמנת תלמידים' }).click()
  await expect(page).toHaveURL(/\/i(\?|$)/)
  await expect(page.getByTestId('getting-started')).toBeVisible()

  await page.getByTestId('demo-load').first().click()
  await expect(page.getByTestId('demo-banner')).toBeVisible()
  await page.goto('/i/students')
  await expect(page.getByTestId('student-row')).toHaveCount(4)
  await page.goto('/i')
  await page.getByTestId('demo-clear').click()
  await page.getByRole('button', { name: 'כן, למחוק' }).click()
  await expect(page.getByTestId('demo-banner')).toHaveCount(0)
  await page.goto('/i/students')
  await expect(page.getByTestId('student-row')).toHaveCount(0)
})

test('feedback goes from the More menu in a few taps', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/more')
  await page.getByTestId('feedback-entry').click()
  await page.getByTestId('feedback-mood-4').click()
  await page.getByTestId('feedback-message').fill('היומן מעולה, חסר לי סינון לפי רכב בתצוגת שבוע')
  await page.getByTestId('feedback-send').click()
  await expect(page.getByTestId('feedback-thanks')).toBeVisible()
})
