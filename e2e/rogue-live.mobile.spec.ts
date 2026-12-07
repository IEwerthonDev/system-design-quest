import { expect, test, type Page } from '@playwright/test';

/**
 * Onda ao vivo on touch (AD-110, MOBILE.md §6 projects): the time button and the pause stay in the thumb zone with
 * 44 px targets, inside the screen and off the drawing; the button text follows the speed; a fix in the middle of the
 * wave says the bottleneck held. Needs VITE_ULTIMATUM_ENABLED=true.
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

async function reachable(page: Page, testId: string): Promise<void> {
  const box = (await page.getByTestId(testId).boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 1);
  /* thumb zone: bottom half when upright, right edge when sideways, anywhere on a tablet */
  if (vp.width < 600) expect(box.y).toBeGreaterThan(vp.height / 2);
  else if (vp.height <= 500) expect(box.x).toBeGreaterThan(vp.width / 2);
}

test('Ultimato ao vivo no toque: botão de tempo e pausa ao alcance do polegar, conserto no meio reconhecido', async ({ page }, info) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('sdq-intro-seen', '1');
    window.localStorage.setItem('sdq-ultimato-intro-count', '9');
    window.localStorage.setItem('sdq-e2e-wave-ms', '24000');
  });
  await page.goto('/play?ultimato=123');
  test.skip(!(await page.getByTestId('rogue-hud').waitFor({ state: 'attached', timeout: 10_000 }).then(() => true, () => false)), 'Ultimato desligado neste build (VITE_ULTIMATUM_ENABLED)');

  const time = page.getByTestId('rogue-start-wave');
  await expect(time).toBeVisible();
  await expect(time).toContainText('Iniciar onda');
  await reachable(page, 'rogue-start-wave');
  await setApps(page, 1);

  await time.tap();
  await expect.poll(async () => (await rogue(page))?.status).toBe('wave');
  await expect(time).toContainText('Acelerar');
  await reachable(page, 'rogue-start-wave');
  await reachable(page, 'rogue-wave-pause');
  await expect(page.getByTestId('rogue-wave-track')).toBeVisible();
  await expect.poll(async () => (await rogue(page))?.live?.clock ?? 0, { timeout: 15_000 }).toBeGreaterThan(12);

  await page.getByTestId('rogue-wave-pause').tap();
  await expect.poll(async () => (await rogue(page))?.live?.paused).toBe(true);
  await setApps(page, 4);
  await expect.poll(async () => (await rogue(page))?.live?.resolved ?? '', { timeout: 5000 }).toContain('aguentou');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-conserto-no-meio.png` });
  await page.getByTestId('rogue-wave-pause').tap();

  await time.tap();
  await expect(time).toContainText('Velocidade normal');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-acelerado.png` });
  await expect.poll(async () => (await rogue(page))?.status, { timeout: 15_000 }).not.toBe('wave');
  await expect(time).toContainText('Iniciar onda');
});
