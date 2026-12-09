import { expect, type Page } from '@playwright/test';

const sealed = (id: string) => ({ problemId: id, bestScore: 90, bestVerdict: 'PASS', bestXp: 90, updatedAt: '2026-12-01T00:00:00.000Z', modes: ['study'], locales: ['pt-BR'], firstPassAt: '2026-12-01T00:00:00.000Z', sealed: true });

/** F1 → M2 sealed: the last mission of the track (D1, the boss) is open. */
export const BOSS_PROGRESS = JSON.stringify({
  v: 2,
  quests: Object.fromEntries(['url-shortener', 'rate-limiter', 'chat-system', 'news-feed'].map((id) => [id, sealed(id)])),
  incidents: {},
  achievements: {},
  counters: { comparisons: 0, survivedEvents: [] },
});

export async function openBossMission(page: Page, opts: { reduceMotion?: boolean } = {}): Promise<void> {
  await page.addInitScript(
    ({ progress, reduce }) => {
      try {
        if (window.sessionStorage.getItem('sdq-boss-e2e')) return;
        window.sessionStorage.setItem('sdq-boss-e2e', '1');
        window.localStorage.clear();
        window.localStorage.setItem('sdq-intro-seen', '1');
        window.localStorage.setItem('sdq-progress', progress);
        window.localStorage.setItem('sdq-user-preferences', JSON.stringify({ soundEnabled: false, reduceMotion: reduce, fxQuality: 'auto' }));
      } catch {
        /* sandboxed frame */
      }
    },
    { progress: BOSS_PROGRESS, reduce: opts.reduceMotion ?? false },
  );
  await page.goto('/play');
  await page.getByTestId('problem-study-delivery-app').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
}

export async function releaseHorde(page: Page, speed: 1 | 2 | 5 = 5): Promise<void> {
  await page.evaluate((s) => {
    const g = window.__SDQ_E2E__!.getGraph();
    window.__SDQ_E2E__!.setGraph({ ...g, simulation: { ...g.simulation!, speed: s } });
  }, speed);
  await page.evaluate(() => (document.querySelector('[data-testid=sim-start]') as HTMLButtonElement).click());
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.boss?.status)).toBe('fighting');
}
