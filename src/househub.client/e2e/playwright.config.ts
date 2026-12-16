import { defineConfig } from '@playwright/test'

export default defineConfig({
  testMatch: '**/*.pw.ts',
  workers: 1,
  outputDir: '../../../tests/househub-results',
  reporter: 'line',
  timeout: 30_000,
  use: {
    browserName: process.env.HOUSEHUB_ENGINE === 'webkit' ? 'webkit' : 'chromium',
    channel: process.env.HOUSEHUB_ENGINE === 'webkit' ? undefined : process.env.HOUSEHUB_BROWSER,
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'phone', use: { viewport: { width: 393, height: 852 } } },
    { name: 'tablet', use: { viewport: { width: 1024, height: 768 } } },
  ],
})
