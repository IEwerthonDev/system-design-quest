import { expect, test, type Page } from '@playwright/test';
import { arenaNames, FEED_PROGRESS } from './arena-names';

/**
 * AD-120 on the six sizes of MOBILE.md §6: the home arena fits, the way in is in the first screen, nothing scrolls
 * sideways, every target of the arena is ≥ 44px, the drawing stays inside the scene, and turning the phone keeps it.
 */
const PROGRESS = JSON.stringify({
  v: 2,
  quests: Object.fromEntries(
    ['url-shortener', 'rate-limiter', 'chat-system', 'news-feed', 'delivery-app'].map((id, i) => [
      id,
      { problemId: id, bestScore: 90, bestVerdict: 'PASS', bestXp: 100, updatedAt: `2026-12-0${i + 1}T00:00:00.000Z`, modes: ['study'], locales: ['pt-BR'], firstPassAt: '2026-12-01T00:00:00.000Z', sealed: true },
    ]),
  ),
  incidents: {},
  achievements: {},
  counters: { comparisons: 0, survivedEvents: [] },
});

async function openBoard(page: Page, progress: string | null): Promise<void> {
  await page.addInitScript((p) => {
    if (sessionStorage.getItem('sdq-e2e-init')) return;
    localStorage.clear();
    localStorage.setItem('sdq-intro-seen', '1');
    if (p) localStorage.setItem('sdq-progress', p);
    sessionStorage.setItem('sdq-e2e-init', '1');
  }, progress);
  await page.goto('/play');
  await expect(page.getByTestId('library-arena')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__?.arena?.state)).toMatch(/live|still/);
}

async function audit(page: Page) {
  return page.evaluate(() => {
    const arena = document.querySelector<HTMLElement>('[data-testid="library-arena"]')!;
    const scene = arena.querySelector<HTMLElement>('[data-testid="library-arena-scene"]')!.getBoundingClientRect();
    const box = arena.getBoundingClientRect();
    const play = arena.querySelector<HTMLElement>('[data-testid="library-arena-play"]')!.getBoundingClientRect();
    const small: string[] = [];
    for (const el of arena.querySelectorAll<HTMLElement>('button, a[href]')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.width < 43.5 || r.height < 43.5)) small.push(`${el.textContent?.trim()} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    const outside = [...arena.querySelectorAll<HTMLElement>('.sdq-arena__card')].filter((c) => {
      const r = c.getBoundingClientRect();
      return r.left < scene.left - 1 || r.right > scene.right + 1 || r.top < scene.top - 1 || r.bottom > scene.bottom + 1;
    }).length;
    const scroller = document.querySelector('.sdq-library__scroll')!;
    return {
      hscroll: document.scrollingElement!.scrollWidth > innerWidth + 1 || scroller.scrollWidth > scroller.clientWidth + 1,
      inArena: box.left >= 0 && box.right <= innerWidth + 1,
      playInFirstScreen: play.top >= 0 && play.bottom <= innerHeight,
      sceneHeight: Math.round(scene.height),
      cardHeight: Math.round(arena.querySelector<HTMLElement>('.sdq-arena__card')!.getBoundingClientRect().height),
      outside,
      small,
    };
  });
}

test.describe('Home com a horda no celular e no tablet (AD-120)', () => {
  for (const [label, progress] of [
    ['primeira visita (Encurtador)', null],
    ['trilha selada (App de entregas, 9 peças)', PROGRESS],
  ] as const) {
    test(`${label}: cabe, a entrada está na primeira tela, alvos ≥ 44px e o desenho dentro da cena`, async ({ page }) => {
      await openBoard(page, progress);
      const r = await audit(page);
      expect(r.hscroll).toBe(false);
      expect(r.inArena).toBe(true);
      expect(r.playInFirstScreen).toBe(true);
      expect(r.sceneHeight).toBeGreaterThanOrEqual(180);
      expect(r.cardHeight).toBeGreaterThanOrEqual(22);
      expect(r.outside).toBe(0);
      expect(r.small).toEqual([]);
    });
  }

  test('girar o aparelho não recarrega e a cena se refaz dentro do novo tamanho', async ({ page }) => {
    await openBoard(page, PROGRESS);
    const vp = page.viewportSize()!;
    await page.evaluate(() => ((window as unknown as { __noReload: number }).__noReload = 1));
    await page.setViewportSize({ width: vp.height, height: vp.width });
    await expect.poll(async () => (await audit(page)).outside).toBe(0);
    expect((await audit(page)).hscroll).toBe(false);
    await page.setViewportSize(vp);
    await expect.poll(async () => (await audit(page)).outside).toBe(0);
    expect(await page.evaluate(() => (window as unknown as { __noReload?: number }).__noReload)).toBe(1);
  });
});

test('App de entregas selado: Pedidos e pagamentos e os outros nomes inteiros em até duas linhas', async ({ page }) => {
  await openBoard(page, PROGRESS);
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__?.arena?.missionId)).toBe('delivery-app');
  const names = await arenaNames(page);
  expect(names.map((n) => n.name)).toContain('Pedidos e pagamentos');
  for (const n of names) {
    expect(n.px, n.name).toBeGreaterThanOrEqual(11);
    expect(n.lines, n.name).toBeLessThanOrEqual(2);
  }
  expect(names.filter((n) => n.cut).map((n) => n.name)).toEqual([]);
});

test('nomes dos cartões da arena legíveis: ao menos 11 px na tela e nomes padrão inteiros', async ({ page }) => {
  await openBoard(page, FEED_PROGRESS);
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__?.arena?.missionId)).toBe('news-feed');
  const names = await arenaNames(page);
  expect(names.length).toBeGreaterThanOrEqual(7);
  for (const n of names) expect(n.px, n.name).toBeGreaterThanOrEqual(11);
  expect(names.filter((n) => n.cut).map((n) => n.name)).toEqual([]);
});
