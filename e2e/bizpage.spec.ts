// The business page (2026-12-12) end to end: the chat builder publishes a page at /<slug>, the page
// shows its look, services and actions, the old /t/<slug> link redirects, a draft previews only for its
// owner, and lessons recorded while the price was 0 get the price (and so the debt) after the fact.
import { test, expect, type Page } from '@playwright/test'
import { SEED, signIn, signUp, sql, unique } from './helpers'

async function freshInstructor(page: Page, name: string) {
  const email = unique('biz')
  await page.goto('/auth?mode=signup&role=instructor')
  await signUp(page, { name, phone: '052-7654321', email })
  await expect(page).toHaveURL(/\/onboarding/)
  await page.getByRole('button', { name: 'המשך' }).click()
  await page.getByRole('button', { name: 'המשך' }).click()
  await page.getByRole('button', { name: 'סיום והזמנת תלמידים' }).click()
  await expect(page).toHaveURL(/\/i(\?|$)/)
  return sql(`select id from auth.users where email = '${email}'`).split('\n')[0]!.trim()
}

test('the old /t/ link opens the business page with its actions', async ({ page }) => {
  await page.goto('/t/dana-levi')
  await expect(page).toHaveURL(/\/dana-levi$/)
  await expect(page.getByTestId('page-name')).toContainText('דנה')
  await expect(page.getByTestId('page-actions')).toBeVisible()
  await expect(page.getByTestId('biz-card')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByTestId('page-save').click()
  expect((await download).suggestedFilename()).toBe('dana-levi.vcf')
  // Past the hero, a bar to join appears; it steps aside once the form is on screen.
  await expect(page.getByTestId('page-sticky')).toHaveCount(0)
  await page.getByTestId('biz-card').scrollIntoViewIfNeeded()
  await page.evaluate(() => window.scrollBy(0, -200))
  await expect(page.getByTestId('page-sticky')).toBeVisible()
  // A fixed bar: click it where it is (Playwright's own scroll-into-view would move the page under it).
  await page.getByTestId('page-sticky').getByRole('link', { name: 'הרשמה' }).evaluate((el: HTMLElement) => el.click())
  await expect(page.getByTestId('page-sticky')).toHaveCount(0)
  await expect(page.getByTestId('join-form')).toBeVisible()
})

test('a new instructor builds and publishes a business page through the chat', async ({ page, browser }) => {
  const stamp = String(Date.now()).slice(-6)
  await freshInstructor(page, 'גלית בונה')
  await page.goto('/i/page')
  await page.getByTestId('builder-next').click() // intro
  await expect(page.getByTestId('builder-name')).toHaveValue('גלית בונה')
  await page.getByTestId('builder-business').fill('נהיגה עם גלית')
  await page.getByTestId('builder-next').click()
  await page.getByTestId('builder-area').fill('חיפה והקריות')
  await page.getByTestId('builder-next').click()
  await page.getByTestId('builder-step-headline').getByRole('button', { name: /חיפה והקריות/ }).click()
  await page.getByTestId('builder-next').click()
  await page.getByTestId('builder-svc-refresh').click()
  await page.getByTestId('builder-next').click()
  await page.getByTestId('builder-lang-ar').click()
  await page.getByTestId('builder-years').fill('12')
  await page.getByTestId('builder-next').click()
  await page.getByTestId('builder-step-photo').getByRole('button', { name: 'דילוג' }).click()
  await page.getByTestId('builder-show-phone').check()
  await page.getByTestId('builder-next').click()
  await page.getByTestId('builder-tpl-sunrise').click()
  await expect(page.getByTestId('builder-card').locator('.tpl-sunrise')).toBeVisible()
  await page.getByTestId('builder-next').click()
  const slug = `galit-${stamp}`
  await page.getByTestId('builder-slug').fill(slug)
  await expect(page.getByTestId('builder-slug-state')).toContainText('פנויה')
  await page.getByTestId('builder-next').click()
  await page.getByTestId('builder-publish').click()
  await expect(page.getByTestId('builder-done')).toBeVisible()

  // A tapped answer reopens its step.
  await page.getByTestId('builder-answer-area').click()
  await expect(page.getByTestId('builder-area')).toHaveValue('חיפה והקריות')

  // Anyone sees it at the root.
  const ctx = await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem' })
  const pub = await ctx.newPage()
  await pub.goto(`/${slug}`)
  await expect(pub.getByTestId('page-name')).toContainText('גלית בונה')
  await expect(pub.locator('[data-template="sunrise"]')).toBeVisible()
  await expect(pub.getByTestId('page-headline')).toContainText('חיפה והקריות')
  await expect(pub.getByTestId('page-services')).toContainText('שיעורי ריענון')
  await expect(pub.getByTestId('page-years')).toContainText('12')
  await expect(pub.getByTestId('page-languages')).toContainText('ערבית')
  await expect(pub.getByTestId('page-call')).toHaveAttribute('href', /^tel:\+972527654321$/)
  await expect(pub.getByTestId('page-wa')).toBeVisible()

  // Back to a draft: the stranger loses it, the owner previews it with a banner.
  sql(`update public.instructor_pages set enabled = false where slug = '${slug}'`)
  await pub.reload()
  await expect(pub.getByRole('heading', { name: 'הדף הזה לא זמין' })).toBeVisible()
  await ctx.close()
  await page.goto(`/${slug}`)
  await expect(page.getByTestId('page-draft')).toBeVisible()
  await expect(page.getByTestId('page-name')).toContainText('גלית בונה')
})

test('lessons recorded without a price get it later, and become debt', async ({ page }) => {
  const id = await freshInstructor(page, 'רון מחיר')
  sql(`update public.instructors set lesson_price = 0 where id = '${id}'`)
  const student = sql(`insert into public.students (instructor_id, full_name, phone, licence_category)
    values ('${id}', 'תלמיד בלי מחיר', '+972541112233', 'B') returning id`).split('\n')[0]!.trim()
  sql(`insert into public.lessons (instructor_id, student_id, starts_at, ends_at, units, price, created_by)
    values ('${id}', '${student}', now() - interval '2 days', now() - interval '2 days' + interval '40 minutes', 1, 0, '${id}'),
           ('${id}', '${student}', now() - interval '1 day', now() - interval '1 day' + interval '80 minutes', 2, 0, '${id}')`)
  await page.goto('/i')
  await page.reload()
  const alert = page.getByTestId('alert').filter({ hasText: 'אין מחיר לשיעור' })
  await expect(alert).toBeVisible()
  await alert.click()
  await expect(page).toHaveURL(/\/i\/settings\/prices$/)
  await page.getByLabel('שיעור ₪').fill('200')
  await page.getByRole('button', { name: 'שמירת המחירים' }).click()
  await expect(page.getByTestId('unpriced-offer')).toContainText('2')
  await page.getByTestId('unpriced-apply').click()
  await expect(page.getByTestId('unpriced-offer')).toHaveCount(0)
  expect(sql(`select string_agg(price::int::text, ',' order by starts_at) from public.lessons where student_id = '${student}'`).trim()).toBe('200,400')
  expect(Number(sql(`select balance from private.account('${student}')`).trim())).toBe(-600)
})

test('the seeded instructor sees the builder entry in settings', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/settings/page')
  await expect(page.getByTestId('open-builder')).toBeVisible()
})
