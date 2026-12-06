import { expect, test, type Page } from '@playwright/test';

/**
 * Onda ao vivo (AD-110): one time button starts the wave, then toggles "Acelerar" ↔ "Velocidade normal"; fixing the
 * bottleneck in the middle of the wave enters the log at that second and the status line says it held.
 * Needs VITE_ULTIMATUM_ENABLED=true. The wave is shortened to 24 s at normal speed (sdq-e2e-wave-ms).
 */
const SHOTS = process.env.PRINTS_DIR ?? '';
const rogue = (page: Page) => page.evaluate(() => window.__SDQ_E2E__!.getGameState().rogue ?? null);

async function setApps(page: Page, replicas: number): Promise<void> {
  await page.evaluate((n) => {
    const hooks = window.__SDQ_E2E__!;
    const g = hooks.getGraph();
    hooks.setGraph({ ...g, nodes: g.nodes.map((x) => (x.type === 'app_server' ? { ...x, replicas: n } : x)) });
  }, replicas);
}

test('Ultimato ao vivo: iniciar, acelerar, voltar ao normal e consertar o gargalo no meio da onda', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    window.localStorage.setItem('sdq-intro-seen', '1');
    window.localStorage.setItem('sdq-ultimato-intro-count', '9');
    window.localStorage.setItem('sdq-e2e-wave-ms', '24000');
  });
  await page.goto('/play?ultimato=123');
  test.skip(!(await page.getByTestId('rogue-hud').waitFor({ timeout: 10_000 }).then(() => true, () => false)), 'Ultimato desligado neste build (VITE_ULTIMATUM_ENABLED)');

  const time = page.getByTestId('rogue-start-wave');
  await expect(time).toHaveText('Iniciar onda');
  await expect(page.getByTestId('rogue-wave-mark-peak').first()).toBeAttached();
  await setApps(page, 1);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/desktop-1-antes-da-onda.png` });

  await time.click();
  await expect.poll(async () => (await rogue(page))?.status).toBe('wave');
  await expect(time).toHaveText('Acelerar');
  await expect(page.getByTestId('rogue-wave-pause')).toBeVisible();
  await expect.poll(async () => (await rogue(page))?.live?.clock ?? 0, { timeout: 15_000 }).toBeGreaterThan(12);
  await expect(page.getByTestId('rogue-wave-outcome')).toContainText('Dano até agora');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/desktop-2-onda-falhando.png` });

  await setApps(page, 4);
  await expect.poll(async () => (await rogue(page))?.live?.resolved ?? '', { timeout: 5000 }).toContain('aguentou');
  await expect(page.getByTestId('fx-status')).toContainText('Gargalo resolvido', { timeout: 5000 });
  expect((await rogue(page))?.live?.edits).toBe(1);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/desktop-3-gargalo-resolvido.png` });

  await time.click();
  await expect(time).toHaveText('Velocidade normal');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/desktop-4-acelerado.png` });
  await page.keyboard.press('v');
  await expect(time).toHaveText('Acelerar');
  await page.keyboard.press('v');
  await expect(time).toHaveText('Velocidade normal');

  await expect.poll(async () => (await rogue(page))?.status, { timeout: 15_000 }).not.toBe('wave');
  const done = await rogue(page);
  expect(done?.lastWave?.round).toBe(1);
  await expect(time).toHaveText('Iniciar onda');
  await time.click();
  await expect(time).toHaveText('Velocidade normal');
});
