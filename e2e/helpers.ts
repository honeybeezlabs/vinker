import { execFileSync } from 'node:child_process'
import { expect, type Page } from '@playwright/test'

export const PASSWORD = 'Hege-demo-2026!'
export const SEED = {
  instructor: { email: 'dana@hege.test', name: 'דנה לוי' },
  student: { email: 'noa@hege.test', name: 'נועה כהן' },
  student2: { email: 'omer@hege.test', name: 'עומר פרץ' },
}

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto('/auth')
  await page.getByLabel('אימייל').fill(email)
  await page.getByLabel('סיסמה').fill(password)
  await page.getByRole('button', { name: 'התחברות' }).click()
}

export async function signUp(page: Page, opts: { name: string; phone?: string; email: string; password?: string }) {
  await page.getByLabel('שם מלא').fill(opts.name)
  if (opts.phone) await page.getByLabel('טלפון נייד').fill(opts.phone)
  await page.getByLabel('אימייל').fill(opts.email)
  await page.getByLabel('סיסמה').fill(opts.password ?? PASSWORD)
  // Sign-up requires agreeing to the terms and the privacy policy.
  await page.getByTestId('terms-consent').check()
  await page.getByRole('button', { name: 'יצירת חשבון' }).click()
}

/** Walk the day strip until a day has free slots; select the first chip and return its label. */
export async function pickFirstFreeSlot(page: Page): Promise<string> {
  const days = page.getByRole('option')
  await days.first().waitFor()
  const count = await days.count()
  for (let i = 0; i < count; i++) {
    const day = days.nth(i)
    if (await day.isDisabled()) continue
    await day.click()
    await expect(page.locator('.skeleton')).toHaveCount(0)
    const chips = page.locator('.chip[data-slot]')
    if ((await chips.count()) > 0) {
      const label = (await chips.first().textContent())!.trim()
      await chips.first().click()
      return label
    }
  }
  throw new Error('no free slot found in the booking window')
}

export const unique = (prefix: string) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e4)}@hege.test`

/** Arrange state the UI cannot reach quickly (a lesson starting in an hour). Local stack only. */
export function sql(query: string): string {
  return execFileSync('docker', ['exec', '-i', 'supabase_db_hege', 'psql', '-U', 'postgres', '-At', '-c', query], { encoding: 'utf8' }).trim()
}
