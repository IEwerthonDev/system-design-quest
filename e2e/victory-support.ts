import { expect, type Page } from '@playwright/test';
import { MISSION_FIXTURES } from '../libs/shared/src/missions/fichas';

export const PASS_JUDGE = JSON.stringify({
  verdict: 'PASS',
  score: 92,
  summary: 'ok',
  nextStep: '',
  scaleNarrative: '',
  strengths: [],
  criticalIssues: [],
  improvements: [],
  requirementCoverage: [],
  judgeDebate: { rigorous: '', pragmatic: '', consensus: '' },
});

export async function routePassJudge(page: Page): Promise<void> {
  await page.route('**/api/judge', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: PASS_JUDGE }));
}

/** Fresh player on the F1 canvas, with the given motion and effects settings. */
export async function openF1(page: Page, opts: { reduceMotion?: boolean; fxQuality?: 'auto' | 'off' } = {}): Promise<void> {
  await page.addInitScript(
    ({ reduce, fx }) => {
      try {
        if (window.sessionStorage.getItem('sdq-victory-e2e')) return;
        window.sessionStorage.setItem('sdq-victory-e2e', '1');
        window.localStorage.clear();
        window.localStorage.setItem('sdq-intro-seen', '1');
        window.localStorage.setItem('sdq-user-preferences', JSON.stringify({ soundEnabled: false, reduceMotion: reduce, fxQuality: fx }));
      } catch {
        /* sandboxed frame */
      }
    },
    { reduce: opts.reduceMotion ?? false, fx: opts.fxQuality ?? 'auto' },
  );
  await routePassJudge(page);
  await page.goto('/play');
  await page.getByTestId('problem-study-url-shortener').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
}

/** Draws the great F1 and finishes the mission: the judge says PASS, so the seal comes out. */
export async function sealF1(page: Page): Promise<void> {
  await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), MISSION_FIXTURES['url-shortener/great']!);
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.mission?.currentStepId)).toBeNull();
  await page.evaluate(() => (document.querySelector('[data-testid=submit-button]') as HTMLButtonElement).click());
  await expect(page.getByTestId('victory-screen')).toBeVisible();
}

/** Skips the reveal when it is running and closes the victory screen, leaving the verdict in view. */
export async function closeVictory(page: Page): Promise<void> {
  const screen = page.getByTestId('victory-screen');
  if (!(await screen.isVisible())) return;
  const skip = page.getByTestId('victory-skip');
  if (await skip.isVisible()) await skip.click();
  await page.getByTestId('victory-details').click();
  await expect(screen).toBeHidden();
}
