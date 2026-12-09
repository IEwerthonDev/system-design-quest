import { defineConfig, devices } from '@playwright/test';

/** Touch projects of MOBILE.md §6 at the six audited sizes, on Chrome. */
const touch = { isMobile: true, hasTouch: true, browserName: 'chromium' as const };
const mobile = /mobile\.spec\.ts$/;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: 'list',
  timeout: 60_000,
  use: {
    baseURL: 'http://127.0.0.1:4200',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'desktop', testIgnore: mobile, use: { ...devices['Desktop Chrome'] } },
    { name: 'iphone-em-pe', testMatch: mobile, use: { ...touch, viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 } },
    { name: 'iphone-deitado', testMatch: mobile, use: { ...touch, viewport: { width: 844, height: 390 }, deviceScaleFactor: 3 } },
    { name: 'android-em-pe', testMatch: mobile, use: { ...touch, viewport: { width: 360, height: 780 }, deviceScaleFactor: 3 } },
    { name: 'android-deitado', testMatch: mobile, use: { ...touch, viewport: { width: 780, height: 360 }, deviceScaleFactor: 3 } },
    { name: 'ipad-em-pe', testMatch: mobile, use: { ...touch, viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2 } },
    { name: 'ipad-deitado', testMatch: mobile, use: { ...touch, isMobile: false, viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2 } },
  ],
  webServer: {
    command: 'npx vite --host 127.0.0.1 --port 4200',
    cwd: 'client',
    /* AD-127: o convite do X fica desligado nos e2e; os do convite ligam com localStorage sdq-follow-x-e2e=on */
    env: { VITE_FOLLOW_X: 'off' },
    url: 'http://127.0.0.1:4200',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
