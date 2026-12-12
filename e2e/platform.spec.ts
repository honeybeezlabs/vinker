// The platform layer end to end: a remote signature, licence grades, the school's shared
// vehicles, theory practice on the official bank, and the app running in Russian (LTR).
// Seeded accounts (supabase/seed.sql).
import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { SEED, signIn } from './helpers'

test('a student signs a document remotely and the instructor sees it signed', async ({ page, browser }) => {
  await signIn(page, SEED.student2.email)
  await expect(page).toHaveURL(/\/s$/)
  await page.goto('/s/documents')
  await page.getByTestId('sign-open').first().click()
  await expect(page.getByText('הצהרת בריאות').first()).toBeVisible()

  await page.getByLabel('שם מלא').fill('עומר פרץ')
  const pad = page.locator('canvas').first()
  await pad.scrollIntoViewIfNeeded()
  const box = (await pad.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.6)
  await page.mouse.down()
  for (let i = 1; i <= 12; i++) await page.mouse.move(box.x + box.width * (0.2 + i * 0.05), box.y + box.height * (0.6 - Math.sin(i / 2) * 0.25))
  await page.mouse.up()
  await page.getByTestId('sign-agree').check()
  await page.getByRole('button', { name: 'חתימה ושליחה' }).click()
  await expect(page.getByText('המסמך נחתם ונשלח למורה').first()).toBeVisible()

  const instructor = await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem' })
  const ip = await instructor.newPage()
  await signIn(ip, SEED.instructor.email)
  await expect(ip).toHaveURL(/\/i$/)
  await ip.getByRole('link', { name: /תלמידים/ }).first().click()
  await ip.getByTestId('student-row').filter({ hasText: SEED.student2.name }).click()
  await ip.getByRole('tab', { name: /מסמכים/ }).click()
  await expect(ip.getByText('נחתם').first()).toBeVisible()
  await instructor.close()
})

test('a held A2 licence lowers the A1 minimum to 8 lessons', async ({ page }) => {
  await signIn(page, 'avi@hege.test')
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/students')
  await page.getByTestId('student-row').filter({ hasText: 'גל שושן' }).click()
  await page.getByRole('tab', { name: /דרישות לטסט/ }).click()
  await expect(page.getByText(/המינימום ל־A1 הוא 8/).first()).toBeVisible()
})

test('school members see the shared vehicle board', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/school')
  await expect(page.getByText('בית הספר לנהיגה לוי').first()).toBeVisible()
  await expect(page.getByText('לוח הכלים').first()).toBeVisible()
  await expect(page.getByText('אבי גולן').first()).toBeVisible()
  await expect(page.getByText('קיה פיקנטו').first()).toBeVisible()
})

test('theory practice runs on the official bank', async ({ page }) => {
  await signIn(page, SEED.student2.email)
  await expect(page).toHaveURL(/\/s$/)
  await page.goto('/s/theory')
  await page.getByRole('button', { name: 'התחלת תרגול' }).click()
  await expect(page.getByText(/שאלה 1 מתוך/)).toBeVisible()
  const answers = page.getByRole('group', { name: 'תשובות' }).getByRole('button')
  await answers.first().click()
  await expect(page.getByText(/^(נכון\.|לא הפעם\. התשובה הנכונה מסומנת בירוק\.)$/)).toBeVisible()
})

test('switching to Russian turns the app left-to-right and back', async ({ page }) => {
  await signIn(page, SEED.student.email)
  await expect(page).toHaveURL(/\/s$/)
  await page.goto('/s/me/app')
  await page.getByRole('button', { name: 'Русский' }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru')
  await expect(page.getByText('Теория', { exact: true }).first()).toBeVisible()
  // Put the seeded account back in Hebrew for the other tests.
  await page.getByRole('button', { name: 'עברית' }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
})

// End-to-end document keys. Needs a fresh seed (no keys yet): keys are published once per account.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

async function setUpKeysFor(page: import('@playwright/test').Page): Promise<string> {
  await page.getByTestId('dockey-create-submit').click()
  const code = (await page.getByTestId('dockey-code').textContent())!.trim()
  expect(code).toMatch(/^([A-Z2-7]{4}-){6}[A-Z2-7]{2}$/)
  await page.getByTestId('dockey-saved').check()
  await page.getByTestId('dockey-continue').click()
  await expect(page.getByTestId('document-files')).toBeVisible()
  return code
}

test('documents are end-to-end encrypted: the server holds no readable key, and a new device needs the paper code', async ({ browser }) => {
  // Instructor makes a key first (a student upload needs the instructor's public key).
  const iCtx = await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem' })
  const ip = await iCtx.newPage()
  await signIn(ip, SEED.instructor.email)
  await expect(ip).toHaveURL(/\/i$/)
  await ip.goto('/i/students')
  await ip.getByTestId('student-row').filter({ hasText: SEED.student2.name }).click()
  await ip.getByRole('tab', { name: /מסמכים/ }).click()
  await setUpKeysFor(ip)

  // Student makes a key and uploads a picture.
  const sCtx = await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem' })
  const sp = await sCtx.newPage()
  await signIn(sp, SEED.student2.email)
  await expect(sp).toHaveURL(/\/s$/)
  await sp.goto('/s/documents')
  const code = await setUpKeysFor(sp)
  await sp.getByTestId('document-upload').first().click()
  await sp.getByTestId('document-file-input').setInputFiles({ name: 'id.png', mimeType: 'image/png', buffer: PNG })
  await sp.getByTestId('document-upload-submit').click()
  await expect(sp.getByTestId('document-row')).toHaveCount(1)

  // What the server holds: no file key, and the stored bytes are not the picture.
  const anon = /VITE_SUPABASE_ANON_KEY=(\S+)/.exec(readFileSync('.env.local', 'utf8'))![1]!
  const evidence = await sp.evaluate(async (anonKey) => {
    const tokenKey = Object.keys(localStorage).find((k) => /auth-token$/.test(k))!
    const { access_token } = JSON.parse(localStorage.getItem(tokenKey)!)
    const base = 'http://127.0.0.1:54321'
    const headers: Record<string, string> = { Authorization: `Bearer ${access_token}`, apikey: anonKey }
    const rows = await (await fetch(`${base}/rest/v1/documents?select=path,key,wrapped_keys`, { headers })).json()
    const bytes = new Uint8Array(await (await fetch(`${base}/storage/v1/object/authenticated/documents/${rows[0].path}`, { headers })).arrayBuffer())
    return { key: rows[0].key, wrapped: Object.keys(rows[0].wrapped_keys).length, png: bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e, size: bytes.length }
  }, anon)
  expect(evidence.key).toBeNull()
  expect(evidence.wrapped).toBe(2)
  expect(evidence.png).toBe(false)

  // The instructor opens it (their own key, nothing shared with the student's browser).
  await ip.reload()
  await ip.getByRole('tab', { name: /מסמכים/ }).click()
  await ip.getByTestId('document-row').first().getByRole('button').first().click()
  await expect(ip.locator('.viewer img')).toBeVisible({ timeout: 15_000 })
  await iCtx.close()

  // A new device for the student: no key there, so the app asks for the paper code, and a wrong one is refused.
  await sp.evaluate(() => new Promise<void>((resolve) => { const r = indexedDB.deleteDatabase('winker-keys'); r.onsuccess = r.onerror = r.onblocked = () => resolve() }))
  await sp.reload()
  await expect(sp.getByTestId('dockey-restore')).toBeVisible()
  await sp.getByLabel('קוד שחזור').fill('AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AA')
  await sp.getByTestId('dockey-restore-submit').click()
  await expect(sp.getByText(/הקוד לא מתאים/)).toBeVisible()
  await sp.getByLabel('קוד שחזור').fill(code.toLowerCase())
  await sp.getByTestId('dockey-restore-submit').click()
  await expect(sp.getByTestId('document-files')).toBeVisible()
  await sp.getByTestId('document-row').first().getByRole('button').first().click()
  await expect(sp.locator('.viewer img')).toBeVisible({ timeout: 15_000 })
  await sCtx.close()
})
