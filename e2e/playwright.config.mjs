import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  workers: 1, // alle Tests teilen sich einen Emulator
  timeout: 30_000,
  expect: { timeout: 8_000 },
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:5199',
    viewport: { width: 1280, height: 1000 },
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    serviceWorkers: 'block',
    actionTimeout: 8_000,
    screenshot: 'only-on-failure'
  },
  webServer: {
    command: 'cd .. && npx vite preview --config e2e/vite.config.mjs',
    url: 'http://localhost:5199',
    reuseExistingServer: false
  }
});
