// A new profile photo is framed before it is saved: drag and zoom inside the circle, then save a
// square. Cancelling keeps nothing; inside the instructor's student form, Escape closes only the
// photo editor, not the form under it.
import { test, expect, type Page } from '@playwright/test'
import { SEED, signIn } from './helpers'

/** A 600x300 PNG with a left half and a right half of different colours. */
async function widePng(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 600; c.height = 300
    const x = c.getContext('2d')!
    x.fillStyle = '#e5383b'; x.fillRect(0, 0, 300, 300)
    x.fillStyle = '#2f6bff'; x.fillRect(300, 0, 300, 300)
    return c.toDataURL('image/png').split(',')[1]!
  })
  return Buffer.from(b64, 'base64')
}

test('a student frames a new photo before it is saved, as a square', async ({ page }) => {
  await signIn(page, SEED.student.email)
  await expect(page).toHaveURL(/\/s$/)
  await page.goto('/s/me/profile')
  const png = await widePng(page)
  const input = page.getByTestId('my-photo-input')

  // Cancel keeps nothing.
  await input.setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: png })
  await expect(page.getByTestId('photo-crop')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('photo-crop')).toHaveCount(0)

  // Frame it: drag, zoom, save.
  await input.setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: png })
  const frame = page.getByTestId('photo-crop-frame')
  await expect(frame).toBeVisible()
  const box = (await frame.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2, { steps: 6 })
  await page.mouse.up()
  await page.getByTestId('photo-crop-zoom').fill('2')
  const uploaded = page.waitForResponse((r) => r.url().includes('/storage/v1/object/') && r.request().method() === 'POST')
  await page.getByTestId('photo-crop-save').click()
  expect((await uploaded).ok()).toBe(true)
  await expect(page.getByTestId('photo-crop')).toHaveCount(0)

  // The saved photo is square, at most 512px, and shows the left (red) half the drag brought in.
  const img = page.getByTestId('my-profile').locator('img').first()
  await expect(img).toBeVisible()
  // Read the stored file itself (fetched, so the canvas is not tainted by the storage origin).
  const pixel = await img.evaluate(async (el: HTMLImageElement) => {
    const bmp = await createImageBitmap(await (await fetch(el.src)).blob())
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height
    const x = c.getContext('2d')!; x.drawImage(bmp, 0, 0)
    const [r, , b] = x.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data
    return { w: bmp.width, h: bmp.height, r, b }
  })
  expect(pixel.w).toBe(pixel.h)
  expect(pixel.w).toBeLessThanOrEqual(512)
  expect(pixel.r!).toBeGreaterThan(pixel.b!)
})

test('in the student form, Escape closes the photo editor but not the form', async ({ page }) => {
  await signIn(page, SEED.instructor.email)
  await expect(page).toHaveURL(/\/i$/)
  await page.goto('/i/students')
  await page.getByRole('button', { name: 'הוספת תלמיד' }).first().click()
  // The photo lives under "more details".
  await page.locator('button[aria-expanded="false"]').filter({ hasText: /פרטים/ }).first().click()
  const png = await widePng(page)
  await page.getByTestId('student-photo-input').setInputFiles({ name: 's.png', mimeType: 'image/png', buffer: png })
  await expect(page.getByTestId('photo-crop')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('photo-crop')).toHaveCount(0)
  await expect(page.getByTestId('student-photo-input')).toBeAttached()
  await page.getByTestId('student-photo-input').setInputFiles({ name: 's.png', mimeType: 'image/png', buffer: png })
  await page.getByTestId('photo-crop-save').click()
  await expect(page.getByTestId('photo-crop')).toHaveCount(0)
  await expect(page.getByTestId('student-photo').locator('img[src^="blob:"]')).toBeVisible()
})
