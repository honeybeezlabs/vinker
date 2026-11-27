// Frames of the opening screen: /tmp/hege-shots/splash-*.png
import { test } from '@playwright/test'

for (const locale of ['he', 'ru'] as const) {
  test(`splash ${locale}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.addInitScript((l) => localStorage.setItem('hege:locale', l), locale)
    await page.goto('/')
    await page.waitForTimeout(300); await page.screenshot({ path: `/tmp/hege-shots/splash-${locale}-early.png` })
    await page.waitForTimeout(900); await page.screenshot({ path: `/tmp/hege-shots/splash-${locale}-full.png` })
    await page.waitForTimeout(1600); await page.screenshot({ path: `/tmp/hege-shots/splash-${locale}-after.png` })
  })
}
