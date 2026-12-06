import { expect, test } from '@playwright/test';
import { MISSION_FIXTURES } from '../libs/shared/src/missions/fichas';
import { PRINTS, routeStructuralJudge, unlockF2 } from './contract-support';

const GREAT = MISSION_FIXTURES['rate-limiter/great']!;

test('passo único, carga da missão e prometido × entregue no toque', async ({ page }, info) => {
  await unlockF2(page);
  await routeStructuralJudge(page);
  await page.goto('/play');
  await page.getByTestId('problem-study-rate-limiter').click();
  await expect(page.getByTestId('brief-step')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  const pills = page.locator('.sdq-brief-step__pill');
  for (let i = 0; i < (await pills.count()); i += 1) expect((await pills.nth(i).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.getByTestId('briefing-start').click();
  await page.getByTestId('estimate-input-replicas').fill('10');
  await page.getByTestId('estimate-continue').click();
  const chips = page.locator('[data-suggestion-text]');
  for (let i = 0; i < 3; i += 1) await chips.nth(i).click();
  await page.screenshot({ path: `${PRINTS}/${info.project.name}-01-passo-unico.png` });
  await page.getByTestId('requirements-advance').click();
  if (await page.getByTestId('requirements-advance').isVisible()) await page.getByTestId('requirements-advance').click();
  await expect(page.getByTestId('component-palette')).toBeAttached();
  await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), GREAT);
  await expect(page.getByTestId('dock-load')).toBeVisible();
  await expect(page.getByTestId('dock-load')).toContainText('Carga da missão');
  await expect(page.getByTestId('sim-traffic')).toBeHidden();
  const load = (await page.getByTestId('dock-load').boundingBox())!;
  expect(load.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: `${PRINTS}/${info.project.name}-02-canvas-carga-da-missao.png` });
  await page.evaluate(() => (document.querySelector('[data-testid=submit-button]') as HTMLButtonElement).click());
  await page.getByTestId('result-tab-requirements').click();
  await expect(page.getByTestId('result-contract')).toBeVisible();
  await page.getByTestId('result-contract').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${PRINTS}/${info.project.name}-03-resultado-prometido-x-entregue.png` });
});
