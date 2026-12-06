import { expect, test, type Page } from '@playwright/test';

/**
 * Ultimato only with VITE_ULTIMATUM_ENABLED=true and F2 sealed. RG-11 / T22: a whole run with the keyboard
 * alone — Tab to "Iniciar onda", Enter; arrows and Enter on the Crossroads and Bênção cards; the end screen.
 */
const SEALED_F2 = JSON.stringify({
  completions: {
    'url-shortener': { problemId: 'url-shortener', verdict: 'PASS', score: 90, completedAt: '2026-12-01T00:00:00.000Z' },
    'rate-limiter': { problemId: 'rate-limiter', verdict: 'PASS', score: 88, completedAt: '2026-12-01T00:00:00.000Z' },
  },
});

async function tabTo(page: Page, testId: string, max = 250): Promise<void> {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate((id) => document.activeElement?.getAttribute('data-testid') === id, testId)) return;
  }
  throw new Error(`Tab never reached ${testId}`);
}

const rogue = (page: Page) => page.evaluate(() => window.__SDQ_E2E__!.getGameState().rogue ?? null);

test('Ultimato: corrida inteira só no teclado', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript((progress) => {
    window.localStorage.setItem('sdq-progress', progress);
    window.localStorage.setItem('sdq-intro-seen', '1');
  }, SEALED_F2);
  await page.goto('/play?ultimato=123');
  const hud = page.getByTestId('rogue-hud');
  test.skip(!(await hud.waitFor({ timeout: 10_000 }).then(() => true, () => false)), 'Ultimato desligado neste build (VITE_ULTIMATUM_ENABLED)');

  const seen = new Set<string>();
  for (let step = 0; step < 40; step++) {
    const s = await rogue(page);
    if (!s || s.status === 'ended') break;
    seen.add(s.status);
    if (s.status === 'building') {
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await tabTo(page, 'rogue-start-wave');
      await page.keyboard.press('Enter');
      await expect.poll(async () => JSON.stringify((await rogue(page))?.lastWave ?? null)).not.toBe(JSON.stringify(s.lastWave ?? null));
    } else {
      const testId = s.status === 'crossroads' ? 'rogue-card-0' : 'rogue-boon-0';
      await tabTo(page, testId, 40);
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Enter');
      await expect.poll(async () => (await rogue(page))?.status).not.toBe(s.status);
    }
  }
  expect(seen).toContain('building');
  expect(seen).toContain('crossroads');
  expect((await rogue(page))?.status).toBe('ended');
  await expect(page.getByTestId('rogue-end')).toBeVisible();
  await tabTo(page, 'rogue-end-again', 40);
});
