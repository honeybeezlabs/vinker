// The instructor's desk beyond the diary: vehicles, the pre-test requirements report,
// money, test results, and what the student sees of all of it. Seeded accounts.
import { test, expect } from '@playwright/test'
import { SEED, signIn } from './helpers'

test('instructor adds a vehicle and logs a service', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/vehicles')
  await expect(page.getByText('טויוטה יאריס')).toBeVisible()
  // The Yaris insurance runs out in 12 days in the seed: the list says so.
  await expect(page.getByText(/ביטוח · עוד \d+ ימים/).first()).toBeVisible()

  await page.getByRole('button', { name: 'רכב חדש' }).click()
  const name = `סקודה ${Date.now() % 10000}`
  const form = page.getByRole('dialog', { name: 'רכב חדש' })
  await form.getByLabel('שם הרכב').fill(name)
  await form.getByLabel('מספר רישוי', { exact: true }).fill('99-888-77')
  await form.getByRole('button', { name: 'הוספת הרכב' }).click()
  await expect(page.getByText('הרכב נוסף')).toBeVisible()

  await page.getByRole('link', { name: new RegExp(name) }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
  await page.getByRole('button', { name: 'רישום' }).click()
  await page.getByLabel('מה נעשה').fill('טיפול ראשון')
  await page.getByLabel('קילומטראז׳').fill('15000')
  await page.getByLabel('עלות ₪').fill('900')
  await page.getByRole('button', { name: 'שמירה' }).click()
  await expect(page.getByText('נרשם ביומן הרכב')).toBeVisible()
  await expect(page.getByText('טיפול ראשון')).toBeVisible()
  await expect(page.getByText('15,000')).toBeVisible()

  // Clean up so the seed keeps its three vehicles.
  await page.getByRole('button', { name: 'הסרת הרכב' }).click()
  await page.getByRole('button', { name: 'כן, להסיר' }).click()
  await expect(page).toHaveURL(/\/i\/vehicles$/)
  await expect(page.getByText(name)).toHaveCount(0)
})

test('the readiness report follows the requirements the instructor ticks', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/tests')
  // Noa meets everything in the seed and already has a test booked.
  const ready = page.getByTestId('ready-student')
  await expect(ready.filter({ hasText: SEED.student.name })).toBeVisible()
  await expect(ready.filter({ hasText: SEED.student.name })).toContainText('נקבע')

  // Omer is missing theory. Tick it in his file and the report shows one fewer open item.
  await page.getByRole('link', { name: new RegExp(SEED.student2.name) }).click()
  await expect(page).toHaveURL(/tab=test/)
  const theory = page.getByTestId('req-theory')
  await expect(theory).toHaveAttribute('aria-pressed', 'false')
  await theory.click()
  await expect(theory).toHaveAttribute('aria-pressed', 'true')
  await page.goto('/i/tests')
  await expect(page.getByRole('link', { name: new RegExp(SEED.student2.name) })).toContainText('חסרות 3')

  // Untick, so the seed stays as it was.
  await page.getByRole('link', { name: new RegExp(SEED.student2.name) }).click()
  await page.getByTestId('req-theory').click()
  await expect(page.getByTestId('req-theory')).toHaveAttribute('aria-pressed', 'false')
})

test('a recorded payment clears a debt, and deleting it brings the debt back', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/finance')
  const debt = page.getByTestId('debt-row').filter({ hasText: SEED.student2.name })
  await expect(debt).toContainText('חוב')
  await debt.getByRole('button', { name: 'שולם' }).click()
  // The sheet opens with the debt filled in.
  const amount = page.getByLabel('סכום')
  await expect(amount).not.toHaveValue('')
  const owed = await amount.inputValue()
  await page.getByRole('button', { name: 'רישום', exact: true }).click()
  await expect(page.getByText(/נרשם$/)).toBeVisible()
  await expect(page.getByTestId('debt-row').filter({ hasText: SEED.student2.name })).toHaveCount(0)

  // Remove the payment from his file; the debt returns.
  await page.getByRole('link', { name: new RegExp(SEED.student2.name) }).first().click()
  await expect(page).toHaveURL(/tab=money/)
  await expect(page.getByText('מאוזן').first()).toBeVisible()
  await page.getByRole('button', { name: 'מחיקת רישום' }).first().click()
  await expect(page.getByText('חוב').first()).toBeVisible()
  expect(Number(owed)).toBeGreaterThan(0)
})

test('instructor books a weekly series in one go', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/calendar')
  await page.getByRole('button', { name: 'שיעור חדש' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'קביעה ביומן' })
  await dialog.getByLabel('עם מי').selectOption({ label: SEED.student2.name })
  // Late in the day today may have no free slots left: walk forward to a day that has some.
  const days = dialog.getByRole('listbox', { name: 'בחירת יום' }).getByRole('option')
  for (let i = 0; i < 10; i++) {
    await days.nth(i).click()
    await expect(dialog.locator('.skeleton')).toHaveCount(0)
    if (await dialog.locator('.chip[data-slot]').count()) break
  }
  await dialog.locator('.chip[data-slot]').last().click()
  await dialog.getByLabel('לחזור כל שבוע באותה שעה').selectOption('2')
  await dialog.getByRole('button', { name: 'קביעת 2 שיעורים' }).click()
  await expect(page.getByText('נקבעו 2 שיעורים')).toBeVisible()
})

test('the student sees progress, requirements, summaries and the bell', async ({ page }) => {
  await signIn(page, SEED.student.email)
  await expect(page).toHaveURL(/\/s$/)
  // Home leads with the next thing on the road and links to the full picture.
  await expect(page.getByTestId('next-lesson')).toBeVisible()
  await page.getByRole('link', { name: /לכל ההתקדמות/ }).click()
  await expect(page).toHaveURL(/\/s\/progress/)
  const hero = page.getByTestId('progress-hero')
  await expect(hero).toContainText('הטסט נקבע.')
  await expect(hero).toContainText('6/6')

  await expect(page.getByTestId('req-theory')).toContainText('מבחן תיאוריה')
  // Read-only for the student: the row is not a button.
  await expect(page.getByTestId('req-theory')).not.toHaveAttribute('aria-pressed', /.*/)

  await page.getByRole('tab', { name: /מטרות לימוד/ }).click()
  await expect(page.getByText('חניה במקביל')).toBeVisible()
  await page.getByRole('tab', { name: /סיכומים/ }).click()
  await expect(page.getByText('עברת את המבחן הפנימי. נהיגה רגועה ובטוחה.')).toBeVisible()

  // Rate that lesson.
  await page.getByText('עברת את המבחן הפנימי. נהיגה רגועה ובטוחה.').click()
  await page.getByRole('radio', { name: '5 כוכבים' }).click()
  await expect(page.getByText('תודה על הדירוג')).toBeVisible()
})

test('a student booking rings the instructor bell', async ({ browser }) => {
  const s = await (await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem' })).newPage()
  const i = await (await browser.newContext({ locale: 'he-IL', timezoneId: 'Asia/Jerusalem' })).newPage()
  await signIn(i, SEED.instructor.email)
  await expect(i).toHaveURL(/\/i$/)
  await signIn(s, 'itai@hege.test')
  await expect(s).toHaveURL(/\/s$/)

  await s.getByTestId('book-cta').click()
  await s.getByTestId('nearest-slot').click()
  await s.getByTestId('confirm-booking').click()
  await expect(s.getByText('השיעור נקבע')).toBeVisible()

  await i.goto('/i/notifications')
  await expect(i.getByText('איתי מזרחי · שיעור חדש').first()).toBeVisible()
})

test('typing a plate fills the vehicle from the ministry registry', async ({ page }) => {
  // The registry is the open data.gov.il API. Answer it here so the test never depends on the network.
  await page.route('https://data.gov.il/api/3/action/datastore_search**', (route) => {
    const url = new URL(route.request().url())
    const cars = url.searchParams.get('resource_id') === '053cea08-09bc-40ec-8f7a-156f0677aff3'
    const records = cars ? [{ mispar_rechev: 3903171, tozeret_nm: 'מזדה יפן', kinuy_mishari: 'MAZDA 3', shnat_yitzur: 2010, tzeva_rechev: 'שנהב לבן', sug_delek_nm: 'בנזין', tokef_dt: '2027-11-20' }] : []
    return route.fulfill({ json: { success: true, result: { records } } })
  })
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/vehicles')
  await page.getByRole('button', { name: 'רכב חדש' }).click()
  const form = page.getByRole('dialog', { name: 'רכב חדש' })
  await form.getByLabel('מספר רישוי', { exact: true }).fill('39-031-71')
  await expect(form.getByTestId('plate-lookup')).toContainText('מזדה MAZDA 3 2010')
  await expect(form.getByLabel('שם הרכב')).toHaveValue('מזדה MAZDA 3 2010')
  await expect(form.getByLabel('טסט שנתי')).toHaveValue('2027-11-20')
})

test('the student file shows the ministry rule for the licence category', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/students')
  await page.getByRole('button', { name: 'הוספת תלמיד' }).click()
  const form = page.getByRole('dialog', { name: 'הוספה לתלמידים' })
  await expect(form.getByTestId('licence-rule')).toContainText('מינימום 28 שיעורים')
  await form.getByLabel('דרגת רישיון').selectOption('A2')
  await expect(form.getByTestId('licence-rule')).toContainText('מינימום 15 שיעורים')
  await expect(form.getByTestId('licence-rule')).toContainText('טסט מגיל 16')
})
