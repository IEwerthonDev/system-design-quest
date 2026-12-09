import { expect, test, type Page } from '@playwright/test';
import { arenaNames, FEED_PROGRESS } from './arena-names';

/**
 * AD-120: the home (Quadro de missões) shows the horde marching on a drawing instead of a static header, with the way
 * into the game on top of it. The scene runs the real engine, stops off screen and with the tab hidden, and stays
 * still with reduced motion.
 */
const SEALED_F1 = JSON.stringify({
  v: 2,
  quests: { 'url-shortener': { problemId: 'url-shortener', bestScore: 88, bestVerdict: 'PASS', bestXp: 88, updatedAt: '2026-12-01T00:00:00.000Z', modes: ['study'], locales: ['pt-BR'], firstPassAt: '2026-12-01T00:00:00.000Z', sealed: true } },
  incidents: {},
  achievements: {},
  counters: { comparisons: 0, survivedEvents: [] },
});

async function openBoard(page: Page, progress: string | null = null): Promise<void> {
  await page.addInitScript((p) => {
    if (sessionStorage.getItem('sdq-e2e-init')) return;
    localStorage.clear();
    localStorage.setItem('sdq-intro-seen', '1');
    if (p) localStorage.setItem('sdq-progress', p);
    sessionStorage.setItem('sdq-e2e-init', '1');
  }, progress);
  await page.goto('/play');
  await expect(page.getByTestId('library-arena')).toBeVisible();
}

const arena = (page: Page) => page.evaluate(() => window.__GAME_STATE__?.arena ?? null);

test.describe('Home: a horda no lugar do painel (AD-120)', () => {
  test('primeira visita: a cena roda o motor de verdade, a horda fere o desenho e o tutorial é a entrada', async ({ page }) => {
    await openBoard(page);
    const header = (await page.locator('.sdq-library__header').boundingBox())!;
    const box = (await page.getByTestId('library-arena').boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(header.y + header.height - 1);
    expect(box.y + box.height).toBeLessThanOrEqual(900);
    await expect.poll(async () => (await arena(page))?.state).toBe('live');
    await expect.poll(async () => (await arena(page))?.origin).toBe('sample');
    const first = (await arena(page))!.rps;
    await expect.poll(async () => (await arena(page))!.rps, { timeout: 8000 }).not.toBe(first);
    await expect.poll(async () => (await arena(page))!.wounded.length, { timeout: 12_000 }).toBeGreaterThan(0);
    await expect(page.getByTestId('library-arena-node-app')).toHaveAttribute('data-tone', /warn|hot/, { timeout: 12_000 });
    await expect(page.locator('.sdq-arena__float').first()).toBeAttached({ timeout: 12_000 });
    await expect(page.getByTestId('library-arena-caption')).toContainText('Desenho de vitrine · Encurtador de links');
    await expect(page.getByTestId('library-total-progress')).toHaveText('0 de 5 seladas · 0 de 20 estrelas');

    const play = page.getByTestId('library-arena-play');
    await expect(play).toHaveAttribute('data-action', 'tutorial');
    await play.click();
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
    await expect.poll(() => page.evaluate(() => [window.__GAME_STATE__.problemId, window.__GAME_STATE__.guidedMode])).toEqual(['url-shortener', true]);
  });

  test('pausa com a aba escondida e fora da tela; volta quando reaparece', async ({ page }) => {
    await openBoard(page);
    await expect.poll(async () => (await arena(page))?.state).toBe('live');
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(async () => (await arena(page))?.state).toBe('paused');
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(async () => (await arena(page))?.state).toBe('live');
    await page.evaluate(() => {
      const s = document.querySelector('.sdq-library__scroll')!;
      s.scrollTop = s.scrollHeight;
    });
    await expect.poll(async () => (await arena(page))?.state).toBe('paused');
  });

  test('depois do selo: vitrine da missão selada, próxima missão e Diagnóstico do dia', async ({ page }) => {
    await openBoard(page, SEALED_F1);
    await expect.poll(async () => (await arena(page))?.origin).toBe('sealed');
    await expect(page.getByTestId('library-arena-caption')).toContainText('Vitrine da missão selada');
    await expect(page.getByTestId('library-arena-diagnosis')).toBeVisible();
    const play = page.getByTestId('library-arena-play');
    await expect(play).toHaveAttribute('aria-label', 'Próxima missão · API que aguenta picos');
    await play.click();
    await expect.poll(() => page.evaluate(() => [window.__GAME_STATE__.phase, window.__GAME_STATE__.problemId])).toEqual(['canvas', 'rate-limiter']);
  });

  test('movimento reduzido: cena parada no pico, legível, sem número voando', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install();
    await openBoard(page, SEALED_F1);
    await expect.poll(async () => (await arena(page))?.state).toBe('still');
    await expect(page.getByTestId('library-arena-node-app')).toHaveAttribute('data-tone', 'hot');
    await expect(page.getByTestId('library-arena-caption')).toContainText('App Server cedendo');
    await expect(page.getByTestId('library-arena-summary')).toContainText('no pico de');
    // a live arena floats damage every few seconds: run the page clock past that, no real sleep
    await page.clock.runFor(1600);
    expect(await page.locator('.sdq-arena__float').count()).toBe(0);
  });

  test('EN: hook, ações e legenda trocam com o idioma', async ({ page }) => {
    await openBoard(page, SEALED_F1);
    await page.getByTestId('locale-en').click();
    await expect(page.locator('.sdq-arena__hook')).toHaveText('The horde is already at the gate. See what gives way and step in to hold it.');
    await expect(page.getByTestId('library-arena-play')).toHaveAttribute('aria-label', 'Next mission · Rate limiter');
    await expect(page.getByTestId('library-arena-diagnosis')).toHaveText('Daily diagnosis');
    await expect(page.getByTestId('library-arena-caption')).toContainText('Sealed mission showcase · URL shortener');
  });
});

test('nomes dos cartões da arena legíveis: ao menos 11 px na tela e nomes padrão inteiros', async ({ page }) => {
  await openBoard(page, FEED_PROGRESS);
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__?.arena?.missionId)).toBe('news-feed');
  const names = await arenaNames(page);
  expect(names.length).toBeGreaterThanOrEqual(7);
  for (const n of names) expect(n.px, n.name).toBeGreaterThanOrEqual(11);
  expect(names.filter((n) => n.cut).map((n) => n.name)).toEqual([]);
});
