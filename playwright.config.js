import { defineConfig, devices } from '@playwright/test'

// End-to-end tests run against the production build, served on their own port: that is the code
// that ships, and unlike the dev server it never rebuilds or reloads while a test is running.
const PORT = 5180
const BASE_URL = `http://localhost:${PORT}`

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
  },
  // `npm run test:e2e` runs Chromium; `npm run test:e2e:all` runs all three engines
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    url: BASE_URL,
    // Always build fresh, so tests never run against an outdated bundle
    reuseExistingServer: false,
    env: { VITE_API_BASE_URL: 'http://localhost:8080' },
  },
})
