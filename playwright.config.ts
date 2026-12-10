import { cpus } from 'node:os';
import { defineConfig, devices } from '@playwright/test';

/** Touch projects of MOBILE.md §6 at the six audited sizes, on Chrome. */
const touch = { isMobile: true, hasTouch: true, browserName: 'chromium' as const };
const mobile = /mobile\.spec\.ts$/;

export default defineConfig({
  testDir: './e2e',
  /* cada teste tem contexto próprio e mocka o /api na própria página: nada de estado entre testes */
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : Math.min(4, Math.max(2, cpus().length - 1)),
  reporter: 'list',
  timeout: 60_000,
  use: {
    baseURL: 'http://127.0.0.1:4200',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'desktop', testIgnore: mobile, use: { ...devices['Desktop Chrome'] } },
    { name: 'iphone-em-pe', testMatch: mobile, use: { ...touch, viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 } },
    { name: 'iphone-deitado', testMatch: mobile, use: { ...touch, viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 } },
    { name: 'android-em-pe', testMatch: mobile, use: { ...touch, viewport: { width: 360, height: 780 }, deviceScaleFactor: 1 } },
    { name: 'android-deitado', testMatch: mobile, use: { ...touch, viewport: { width: 780, height: 360 }, deviceScaleFactor: 1 } },
    { name: 'ipad-em-pe', testMatch: mobile, use: { ...touch, viewport: { width: 820, height: 1180 }, deviceScaleFactor: 1 } },
    { name: 'ipad-deitado', testMatch: mobile, use: { ...touch, isMobile: false, viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 } },
  ],
  webServer: {
    /* build de produção servido pelo `vite preview` (mais rápido e mais perto da Vercel que o dev server);
       pasta própria para não misturar com o dist/client do vercel-build e do orçamento da landing */
    command: 'npx vite build --outDir ../dist/e2e --logLevel warn && npx vite preview --outDir ../dist/e2e --host 127.0.0.1 --port 4200 --strictPort',
    cwd: 'client',
    /* AD-127: o convite do X fica desligado nos e2e; os do convite ligam com localStorage sdq-follow-x-e2e=on.
       VITE_E2E_HOOKS liga os ganchos de teste que o dev server ligava sozinho (DEV). */
    env: { VITE_FOLLOW_X: 'off', VITE_E2E_HOOKS: 'true' },
    url: 'http://127.0.0.1:4200',
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
