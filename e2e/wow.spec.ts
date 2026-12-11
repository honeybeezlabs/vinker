// The 2026-12-11 time-savers end to end: closing a lesson in one sheet, a student telling the
// instructor they are on the way, a freed slot reaching a waiting student, and quick search.
import { test, expect } from '@playwright/test'
import { SEED, signIn, sql } from './helpers'

const NOA = '00000000-0000-4000-8000-000000000120'
const OMER = '00000000-0000-4000-8000-000000000121'
const DANA = '00000000-0000-4000-8000-000000000010'

test('the instructor closes a finished lesson in one sheet', async ({ page }) => {
  sql(`delete from public.lessons where student_id = '${NOA}' and starts_at between now() - interval '3 hours' and now()`)
  const id = sql(`insert into public.lessons (instructor_id, student_id, starts_at, ends_at, units, price, created_by)
    values ('${DANA}', '${NOA}', now() - interval '2 hours', now() - interval '80 minutes', 1, 180, '${DANA}') returning id`).split('\n')[0]
  const paymentsBefore = Number(sql(`select count(*) from public.transactions where student_id = '${NOA}' and kind = 'payment'`))
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  const card = page.getByTestId('wrap-card')
  await expect(card).toBeVisible()
  await card.getByTestId('wrap-open').filter({ hasText: SEED.student.name }).first().click()
  const sheet = page.getByTestId('wrap-sheet')
  await expect(sheet).toBeVisible()
  const note = `נהיגה בכביש מהיר טובה מאוד ${Date.now()}`
  await sheet.getByTestId('wrap-summary').fill(note)
  await page.getByTestId('wrap-paid').click()
  await page.getByTestId('wrap-save').click()
  await expect(page.getByTestId('wrap-done')).toBeVisible()
  await expect(sheet).toHaveCount(0)
  // Check by what was written: earlier open lessons of Noa may sit in the card too.
  expect(id).not.toBe('')
  expect(Number(sql(`select count(*) from public.lessons where student_id = '${NOA}' and wrapped_at is not null and summary = '${note}'`))).toBe(1)
  expect(Number(sql(`select count(*) from public.transactions where student_id = '${NOA}' and kind = 'payment'`))).toBe(paymentsBefore + 1)
})

test('a student tells the instructor they are on the way, and the instructor sees it', async ({ page, browser }) => {
  sql(`delete from public.lessons where student_id = '${OMER}' and starts_at between now() and now() + interval '3 hours'`)
  sql(`insert into public.lessons (instructor_id, student_id, starts_at, ends_at, units, price, created_by)
    values ('${DANA}', '${OMER}', now() + interval '50 minutes', now() + interval '90 minutes', 1, 180, '${DANA}')`)
  await signIn(page, SEED.student2.email)
  await expect(page).toHaveURL(/\/s$/)
  await page.getByTestId('eta-late5').click()
  await expect(page.getByTestId('eta-late5')).toHaveAttribute('aria-pressed', 'true')

  const ctx = await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem' })
  const ip = await ctx.newPage()
  await signIn(ip, SEED.instructor.email)
  await expect(ip).toHaveURL(/\/i$/)
  await expect(ip.getByTestId('next-eta')).toContainText('מאחר 5 דק׳')
  await ctx.close()
})

test('a waiting student hears about a freed slot and books it from the notification', async ({ page }) => {
  sql(`update public.students set wants_earlier = false where instructor_id = '${DANA}'`)
  await signIn(page, SEED.student2.email)
  await expect(page).toHaveURL(/\/s$/)
  await page.getByTestId('earlier-toggle').click()
  await expect(page.getByTestId('earlier-toggle')).toHaveAttribute('aria-checked', 'true')
  // Noa's next lesson more than a day away is cancelled by the instructor.
  const freed = sql(`update public.lessons set status = 'cancelled', cancelled_at = now(), cancelled_by = '${DANA}'
    where id = (select id from public.lessons where student_id = '${NOA}' and status = 'scheduled' and starts_at > now() + interval '30 hours' order by starts_at limit 1)
    returning starts_at`)
  expect(freed).not.toBe('')
  await page.goto('/s/notifications')
  const n = page.getByRole('link').filter({ hasText: 'התפנה שיעור' }).first()
  await expect(n).toBeVisible()
  await n.click()
  await expect(page).toHaveURL(/\/s\/book\?at=/)
  await expect(page.locator('.chip[data-slot][aria-pressed="true"]')).toHaveCount(1)
})

test('quick search finds a student by part of their phone and opens the file', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.getByTestId('palette-open').click()
  const input = page.getByTestId('palette-input')
  await expect(input).toBeFocused()
  await input.fill('2222')
  await expect(page.getByTestId('palette-student').first()).toContainText(SEED.student2.name)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(`/i/students/${OMER}`))
  // On a keyboard, "/" opens it from anywhere outside a text field.
  await expect(page.getByRole('button', { name: 'חזרה' })).toBeVisible() // the new screen has mounted
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('Slash')
  await expect(page.getByTestId('palette-input')).toBeFocused()
})
