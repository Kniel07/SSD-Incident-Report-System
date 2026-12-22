import { defineConfig } from '@playwright/test'

/** Tests the GitHub Pages build under its real sub-path. Build it first; see README, "Public demo". */
export default defineConfig({
  testDir: 'e2e-demo',
  timeout: 45_000,
  expect: { timeout: 8_000 },
  use: { baseURL: 'http://localhost:4173/SSD-Incident-Report-System/', timezoneId: 'Asia/Manila', actionTimeout: 8_000 },
  webServer: { command: 'npx vite preview --mode demo --outDir dist-demo --base /SSD-Incident-Report-System/ --port 4173 --strictPort', url: 'http://localhost:4173/SSD-Incident-Report-System/' },
})
