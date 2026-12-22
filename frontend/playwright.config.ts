import { defineConfig } from '@playwright/test'

/** Runs against a server started with the `demo` profile. See README, "Tests". */
export default defineConfig({
  testDir: 'e2e',
  timeout: 45_000,
  expect: { timeout: 8_000 },
  use: { baseURL: process.env.E2E_URL ?? 'http://localhost:8080', timezoneId: 'Asia/Manila', locale: 'en-PH', actionTimeout: 8_000, screenshot: 'only-on-failure' },
})
