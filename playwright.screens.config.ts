// `npm run screens`: screenshots of every main screen into /tmp/hege-shots (seeded accounts).
import { defineConfig, devices } from '@playwright/test'
import base from './playwright.config'

export default defineConfig({
  ...base,
  testDir: './scripts',
  testMatch: /screens\.ts$/,
  projects: [{ name: 'iphone', use: { ...devices['iPhone 14'], browserName: 'chromium' } }],
})
