import { expect, test, type Page } from '@playwright/test';
import { MISSION_FIXTURES } from '../libs/shared/src/missions/fichas';

const GREAT = MISSION_FIXTURES['url-shortener/great']!;

async function toCanvas(page: Page) {
  await page.addInitScript(() => {
    try {
      window.localStorage.clear();
      window.localStorage.setItem('sdq-intro-seen', '1');
    } catch {
      /* sandboxed frame */
    }
  });
  await page.goto('/play');
  await page.getByTestId('problem-study-url-shortener').click();
  await page.getByTestId('briefing-start').click();
  await expect(page.getByTestId('estimate-panel')).toBeVisible();
  await page.getByTestId('estimate-skip').click();
  await page.getByTestId('requirements-advance').click();
  if (await page.getByTestId('requirements-advance').isVisible()) await page.getByTestId('requirements-advance').click();
  await expect(page.getByTestId('canvas-hud')).toBeVisible();
}

test.describe('mission UI', () => {
  test('F1 with the great design: every goal lights up and the seal comes out', async ({ page }) => {
    await page.route('**/api/judge', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ verdict: 'PASS', score: 90, summary: 'ok', nextStep: '', strengths: [], criticalIssues: [], improvements: [], requirementCoverage: [], judgeDebate: { rigorous: '', pragmatic: '', consensus: '' } }),
      }),
    );
    await toCanvas(page);
    await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), GREAT);
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.mission?.done.length)).toBe(5);
    expect(await page.evaluate(() => window.__GAME_STATE__.mission?.currentStepId)).toBeNull();
    await expect(page.getByTestId('goal-toast')).toContainText('Pronto para Submeter');
    await page.evaluate(() => (document.querySelector('[data-testid=submit-button]') as HTMLButtonElement).click());
    await expect(page.getByTestId('result-seal')).toHaveAttribute('data-sealed', 'true');
    await expect(page.getByTestId('interviewer-questions')).toBeVisible();
  });

  test('the incident banner sits under the simulation bar and 2× still answers during the drill', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await toCanvas(page);
    await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), GREAT);
    await page.getByTestId('sim-speed-5').click();
    await page.evaluate(() => (document.querySelector('[data-testid=incident-setup] [data-testid=incident-start]') as HTMLButtonElement).click());
    await expect(page.getByTestId('incident-banner')).toBeVisible({ timeout: 10_000 });
    const banner = (await page.getByTestId('incident-banner').boundingBox())!;
    const hud = (await page.getByTestId('canvas-hud').boundingBox())!;
    expect(banner.y).toBeGreaterThanOrEqual(hud.y + hud.height - 1);
    await page.getByTestId('sim-speed-2').click();
    expect(await page.evaluate(() => window.__GAME_STATE__.graph.simulation?.speed)).toBe(2);
    const text = page.locator('.sdq-incident-banner__text');
    expect(await text.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
  });
});
