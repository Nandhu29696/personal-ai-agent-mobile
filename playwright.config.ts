import { defineConfig, devices } from '@playwright/test';

// Browser tests for the website. They start the Expo web dev server and fake the API inside the
// browser (see e2e/fake-api.ts), so no backend or database is needed.
//   npx playwright install chromium   (once)
//   npm run e2e
// PLAYWRIGHT_CHANNEL=msedge (or chrome) uses an installed browser instead of downloading one.
const PORT = 8091;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `npx expo start --web --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    env: { CI: '1', EXPO_PUBLIC_API_BASE_URL: 'http://api.test', EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'test-client.apps.googleusercontent.com' },
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
