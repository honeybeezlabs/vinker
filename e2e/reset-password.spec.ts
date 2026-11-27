// Forgot password, end to end: the recovery email lands in the local Mailpit inbox, its link
// opens /reset, a new password is saved, and the old one stops working.
import { test, expect } from '@playwright/test'
import { PASSWORD, signIn, signUp, unique } from './helpers'

const MAILPIT = 'http://127.0.0.1:54324/api/v1'

async function recoveryLink(email: string): Promise<string> {
  for (let i = 0; i < 30; i++) {
    const list = await (await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:${email}`)}`)).json() as { messages: Array<{ ID: string }> }
    if (list.messages?.length) {
      const msg = await (await fetch(`${MAILPIT}/message/${list.messages[0]!.ID}`)).json() as { Text: string; HTML: string }
      const m = (msg.Text + msg.HTML).match(/https?:\/\/[^\s"'<>]+verify[^\s"'<>]*/)
      if (m) return m[0].replace(/&amp;/g, '&')
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('no recovery email')
}

test('a forgotten password is reset from the emailed link', async ({ page, browser }) => {
  const email = unique('reset')
  await page.goto('/auth?mode=signup&role=instructor')
  await signUp(page, { name: 'מורה שוכח', email })
  await expect(page).toHaveURL(/\/onboarding/)

  // A fresh device: ask for the link.
  const ctx = await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem' })
  const p = await ctx.newPage()
  await p.goto('/auth')
  await p.getByLabel('אימייל').fill(email)
  await p.getByTestId('forgot-password').click()
  await p.getByTestId('reset-send').click()
  await expect(p.getByTestId('reset-sent')).toBeVisible()

  // Open the link from the email and choose a new password.
  await p.goto(await recoveryLink(email))
  await expect(p).toHaveURL(/\/reset/)
  await p.getByLabel('סיסמה חדשה').fill('New-pass-2026!')
  await p.getByLabel('שוב, לאימות').fill('New-pass-2026!')
  await p.getByTestId('reset-save').click()
  await expect(p).toHaveURL(/\/onboarding|\/i/)
  await ctx.close()

  // The new password works and the old one does not.
  const c2 = await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem' })
  const q = await c2.newPage()
  await signIn(q, email, PASSWORD)
  await expect(q.getByRole('alert')).toBeVisible()
  await signIn(q, email, 'New-pass-2026!')
  await expect(q).toHaveURL(/\/onboarding|\/i/)
  await c2.close()
})
