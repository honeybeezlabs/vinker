// The welcome tour on the live screens: it walks the real router tab by tab, can be replayed from
// settings and returns there, can be skipped with Escape, and starts by itself only once per person.
import { test, expect, type Page } from '@playwright/test'
import { SEED, signIn } from './helpers'

// The tour never starts by itself under automation (navigator.webdriver); this pretends a person.
const asAPerson = (page: Page) => page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))

/** The lit ring sits over the tab it is about. */
async function expectLit(page: Page, target: string) {
  const ring = page.locator('[data-testid="tour"] .spot')
  await expect(ring).toBeVisible()
  await expect.poll(async () => {
    const r = await ring.boundingBox()
    const t = await page.locator(`[data-tour="${target}"]`).boundingBox()
    return !!r && !!t && r.x <= t.x && r.y <= t.y && r.x + r.width >= t.x + t.width && r.y + r.height >= t.y + t.height
  }).toBe(true)
}

test('an instructor replays the tour from settings: every tab, then back to settings', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await expect(page.getByTestId('tour')).toHaveCount(0)
  await page.goto('/i/settings')
  await page.getByTestId('tour-entry').click()

  const card = page.getByTestId('tour-card')
  await expect(card).toContainText('ברוכים הבאים לוינקר')
  await expect(page.getByTestId('tour-count')).toHaveText('1 מתוך 7')
  const stops: Array<[RegExp, string, string]> = [
    [/\/i$/, 'tab-today', 'היום'],
    [/\/i\/calendar$/, 'tab-calendar', 'יומן'],
    [/\/i\/students$/, 'tab-students', 'תלמידים'],
    [/\/i\/tests$/, 'tab-tests', 'טסטים'],
    [/\/i\/more$/, 'tab-more', 'עוד'],
  ]
  for (const [url, target, title] of stops) {
    await page.getByTestId('tour-next').click()
    await expect(page).toHaveURL(url)
    await expect(card.locator('h2')).toHaveText(title)
    await expectLit(page, target)
  }
  // Back goes one stop back, on its own screen.
  await page.getByTestId('tour-back').click()
  await expect(page).toHaveURL(/\/i\/tests$/)
  await page.getByTestId('tour-next').click()
  await page.getByTestId('tour-next').click()
  await expect(card.locator('h2')).toHaveText('זהו, אפשר לנסוע')
  await expect(page.getByTestId('tour-skip')).toHaveCount(0)
  await page.getByTestId('tour-next').click()
  await expect(page.getByTestId('tour')).toHaveCount(0)
  await expect(page).toHaveURL(/\/i\/settings$/)
})

test('a student replays the tour from the account screen and leaves it with Escape', async ({ page }) => {
  await signIn(page, SEED.student.email)
  await expect(page).toHaveURL(/\/s$/)
  await page.goto('/s/me')
  await page.getByTestId('tour-entry').click()
  await page.getByTestId('tour-next').click()
  await expectLit(page, 'tab-home')
  await page.getByTestId('tour-next').click()
  await expect(page).toHaveURL(/\/s\/lessons$/)
  await expectLit(page, 'tab-lessons')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('tour')).toHaveCount(0)
  await expect(page).toHaveURL(/\/s\/me$/)
})

test('the tour starts by itself once, on the home screen, and not again after it is skipped', async ({ page }) => {
  await asAPerson(page)
  await signIn(page, SEED.student2.email)
  await expect(page).toHaveURL(/\/s$/)
  await expect(page.getByTestId('tour-card')).toBeVisible()
  await expect(page.getByTestId('tour-count')).toHaveText('1 מתוך 7')
  await page.getByTestId('tour-skip').click()
  await expect(page.getByTestId('tour')).toHaveCount(0)
  await page.reload()
  await expect(page).toHaveURL(/\/s$/)
  await page.waitForTimeout(2500)
  await expect(page.getByTestId('tour')).toHaveCount(0)
})

test('in Russian the tour reads left to right: the ring still finds the tab and arrows follow the reading', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/settings')
  await page.getByTestId('locale-ru').click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  try {
    await page.getByTestId('tour-entry').click()
    await expect(page.getByTestId('tour-card')).toContainText('Добро пожаловать в Винкер')
    await expect(page.getByTestId('tour-count')).toHaveText('1 из 7')
    await page.getByTestId('tour-next').click()
    await expectLit(page, 'tab-today')
    await page.keyboard.press('ArrowRight')
    await expect(page).toHaveURL(/\/i\/calendar$/)
    await expectLit(page, 'tab-calendar')
    await page.keyboard.press('ArrowLeft')
    await expect(page).toHaveURL(/\/i$/)
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(/\/i\/settings$/)
  } finally {
    // Dana's language is saved on her profile: put Hebrew back for the other tests.
    await page.goto('/i/settings')
    await page.getByTestId('locale-he').click()
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  }
})
