import type { Page } from '@playwright/test';

const sealed = (id: string) => ({ problemId: id, bestScore: 90, bestVerdict: 'PASS', bestXp: 90, updatedAt: '2026-12-01T00:00:00.000Z', modes: ['study'], locales: ['pt-BR'], firstPassAt: '2026-12-01T00:00:00.000Z', sealed: true });

/** F1 → M2 sealed: the arena shows the 7-card feed drawing (Load Balancer, App Server, Publicações…). */
export const FEED_PROGRESS = JSON.stringify({
  v: 2,
  quests: Object.fromEntries(['url-shortener', 'rate-limiter', 'chat-system', 'news-feed'].map((id) => [id, sealed(id)])),
  incidents: {},
  achievements: {},
  counters: { comparisons: 0, survivedEvents: [] },
});

/** Each card name as the player sees it: font size on screen (after the scene's zoom) and whether it is cut. */
export function arenaNames(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.sdq-arena__name')]
      .filter((el) => el.getBoundingClientRect().width > 0)
      .map((el) => ({
        name: el.textContent ?? '',
        px: parseFloat(getComputedStyle(el).fontSize) * (el.getBoundingClientRect().width / el.offsetWidth),
        cut: el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
      })),
  );
}
