// The whole MVP in one run: instructor signs up and sets hours, invites a student,
// the student joins through the link, books a real slot, and the lesson shows up
// on the instructor's dashboard.
import { test, expect } from '@playwright/test'
import { pickFirstFreeSlot, signUp, unique } from './helpers'

test('instructor onboarding → invite → student booking → instructor sees it', async ({ page, browser }) => {
  const instructorEmail = unique('instructor')
  const studentEmail = unique('student')

  // --- Instructor signs up
  await page.goto('/auth?mode=signup&role=instructor')
  await signUp(page, { name: 'רותם מדריך', phone: '052-9876543', email: instructorEmail })
  await expect(page).toHaveURL(/\/onboarding/)
  await expect(page.getByRole('heading', { name: 'נעים להכיר' })).toBeVisible()
  await expect(page.getByLabel('שם מלא')).toHaveValue('רותם מדריך')
  await page.getByRole('button', { name: 'המשך' }).click()
  await page.getByRole('button', { name: '45 דק׳' }).click()
  await page.getByRole('button', { name: 'המשך' }).click()
  // Every day on, so a free slot exists whatever today is.
  for (const day of ['שישי', 'שבת']) await page.getByRole('switch', { name: `יום ${day}` }).click()
  await page.getByRole('button', { name: 'סיום והזמנת תלמידים' }).click()
  // Onboarding lands on the dashboard, with the first-steps card.
  await expect(page).toHaveURL(/\/i(\?|$)/)
  await expect(page.getByText('החשבון מוכן').first()).toBeVisible()

  // --- Add a student and get the invite link
  await page.goto('/i/students')
  await page.getByRole('button', { name: 'הוספת תלמיד' }).first().click()
  await page.getByLabel('שם מלא').fill('טל תלמיד')
  await page.getByLabel('טלפון נייד').fill('054-1112233')
  await page.getByRole('button', { name: 'הוספה וקבלת קישור הזמנה' }).click()
  const inviteDialog = page.getByRole('dialog', { name: 'קישור הזמנה' })
  await expect(inviteDialog).toBeVisible()
  const inviteUrl = (await inviteDialog.locator('[dir="ltr"]').textContent())!.trim()
  expect(inviteUrl).toMatch(/\/join\/[A-Za-z0-9_-]+$/)
  await expect(page.getByRole('dialog', { name: 'הוספה לתלמידים' })).toBeHidden()
  await page.locator('.sheet-backdrop').click()
  await expect(inviteDialog).toBeHidden()
  await expect(page.getByText('טל תלמיד')).toBeVisible()
  await expect(page.getByTestId('student-row').filter({ hasText: 'טל תלמיד' }).getByText('לא באפליקציה')).toBeVisible()

  // --- Student opens the link in a fresh browser context
  const studentCtx = await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem' })
  const s = await studentCtx.newPage()
  await s.goto(inviteUrl)
  await expect(s.getByText('רותם מדריך')).toBeVisible()
  await expect(s.getByRole('heading', { name: /הזמנה/ })).toBeVisible()
  await s.getByRole('link', { name: 'הצטרפות' }).click()
  await expect(s).toHaveURL(/\/auth\?mode=signup/)
  await signUp(s, { name: 'טל תלמיד', email: studentEmail })
  await expect(s).toHaveURL(/\/s$/)
  await expect(s.getByRole('heading', { name: /טל/ })).toBeVisible()
  await expect(s.getByText('עוד לא נקבע.')).toBeVisible()

  // --- Student books the first free slot
  await s.getByTestId('book-cta').click()
  await expect(s).toHaveURL(/\/s\/book/)
  const slotLabel = await pickFirstFreeSlot(s)
  await s.getByTestId('confirm-booking').click()
  await expect(s.getByText('השיעור נקבע')).toBeVisible()
  await expect(s.getByText(new RegExp(`^\u2066?${slotLabel}–`))).toBeVisible()
  await s.getByRole('link', { name: 'למסך הבית' }).click()
  await expect(s.getByTestId('next-lesson')).toContainText(slotLabel)

  // --- The instructor sees the lesson, and the student is now linked
  await page.goto('/i')
  await expect(page.getByTestId('next-lesson')).toContainText('טל תלמיד')
  await expect(page.getByTestId('next-lesson')).toContainText(slotLabel)
  await page.goto('/i/students')
  await expect(page.getByText('טל תלמיד')).toBeVisible()
  await expect(page.getByText('עוד לא באפליקציה')).toHaveCount(0)

  // --- Student opens the lesson: calendar export is offered; cancel obeys the notice rule.
  await s.goto('/s/lessons')
  await s.locator('.stop').first().click()
  await expect(s.getByRole('button', { name: 'הוספה ליומן של הטלפון' })).toBeVisible()
  const cancelButton = s.getByRole('button', { name: 'ביטול השיעור' })
  if (await cancelButton.isVisible()) {
    await cancelButton.click()
    await s.getByRole('button', { name: 'כן, לבטל' }).click()
    await expect(s.getByText('השיעור בוטל')).toBeVisible()
  } else {
    await expect(s.getByText(/שינוי או ביטול אפשריים עד/)).toBeVisible()
  }

  await studentCtx.close()
})
