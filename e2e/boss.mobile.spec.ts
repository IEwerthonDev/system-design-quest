import { expect, test, type Page } from '@playwright/test';
import { MISSION_FIXTURES } from '../libs/shared/src/missions/fichas';
import { openBossMission, releaseHorde } from './boss-support';

/** AD-117 nos seis tamanhos de MOBILE.md §6: barra, entrada e fim do chefe cabem na tela e não cobrem os controles. */
async function measure(page: Page, testId: string) {
  return page.evaluate((id) => {
    const box = (el: Element | null) => {
      if (!el) return null;
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden') return null;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
    };
    const target = box(document.querySelector(`[data-testid="${id}"]`));
    const chrome = ['.sdq-session-header', '.sdq-cv-tabbar', '.sdq-cv-dock', '.sdq-cv-hand', '.sdq-cv-lrail', '.sdq-cv-hud'].map((sel) => box(document.querySelector(sel))).filter(Boolean) as { x: number; y: number; w: number; h: number }[];
    const overlaps = target ? chrome.filter((c) => target.x < c.x + c.w - 1 && c.x < target.x + target.w - 1 && target.y < c.y + c.h - 1 && c.y < target.y + target.h - 1).length : -1;
    const buttons = [...document.querySelectorAll(`[data-testid="${id}"] button`)].map((b) => b.getBoundingClientRect().height);
    return { target, overlaps, buttons, vw: window.innerWidth, vh: window.innerHeight, scrollX: document.documentElement.scrollWidth > window.innerWidth + 1 };
  }, testId);
}

function expectInside(m: Awaited<ReturnType<typeof measure>>) {
  expect(m.target).not.toBeNull();
  const t = m.target!;
  expect(t.x).toBeGreaterThanOrEqual(0);
  expect(t.y).toBeGreaterThanOrEqual(0);
  expect(t.x + t.w).toBeLessThanOrEqual(m.vw + 1);
  expect(t.y + t.h).toBeLessThanOrEqual(m.vh + 1);
  expect(m.scrollX).toBe(false);
  for (const h of m.buttons) expect(h).toBeGreaterThanOrEqual(44);
}

test('chefe no celular: entrada, barra e fim cabem e não cobrem os controles', async ({ page }) => {
  await openBossMission(page, { reduceMotion: true });
  await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), MISSION_FIXTURES['delivery-app/bad']!);
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.mission != null)).toBe(true);
  await releaseHorde(page, 2);
  const intro = await measure(page, 'boss-intro');
  expectInside(intro);
  await page.getByTestId('boss-intro-go').click();
  const bar = await measure(page, 'boss-bar');
  expectInside(bar);
  expect(bar.overlaps).toBe(0);
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.boss?.status), { timeout: 20_000 }).toBe('lost');
  const end = await measure(page, 'boss-end');
  expectInside(end);
  expect(end.overlaps).toBe(0);
  await expect(page.getByTestId('dock-load')).toContainText('×1,5');
  await expect(page.getByTestId('horde-life')).not.toHaveAttribute('data-state', 'ok');
  await expect(page.getByTestId('horde-life')).not.toContainText('inteira');
});

test('o aviso "Pode concluir a missão" não cobre a barra do chefe', async ({ page }) => {
  await openBossMission(page, { reduceMotion: true });
  await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), MISSION_FIXTURES['delivery-app/great']!);
  await expect(page.getByTestId('goal-toast')).toBeVisible({ timeout: 10_000 });
  await releaseHorde(page, 1);
  await page.getByTestId('boss-intro-go').click();
  const [bar, toast] = await Promise.all([page.getByTestId('boss-bar').boundingBox(), page.getByTestId('goal-toast').boundingBox()]);
  expect(bar).not.toBeNull();
  expect(toast).not.toBeNull();
  const apart = toast!.y >= bar!.y + bar!.height - 1 || bar!.y >= toast!.y + toast!.height - 1 || toast!.x >= bar!.x + bar!.width - 1 || bar!.x >= toast!.x + toast!.width - 1;
  expect(apart).toBe(true);
});

test('"Carga da missão" mede a fase do chefe: o desenho ruim segura a ×1 inteira e não a ×1,5', async ({ page }) => {
  await openBossMission(page, { reduceMotion: true });
  await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), MISSION_FIXTURES['delivery-app/bad']!);
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.mission != null)).toBe(true);
  await releaseHorde(page, 2);
  const life = page.getByTestId('horde-life');
  await expect(life).toHaveAttribute('data-state', 'ok');
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.boss?.multiplier), { intervals: [100], timeout: 15_000 }).toBe(1.5);
  await expect(life).not.toHaveAttribute('data-state', 'ok');
  await expect(life).not.toContainText('inteira');
  await expect(page.getByTestId('dock-load')).toContainText('×1,5');
});

test('a barra do chefe não cobre cartões: a luta começa enquadrada abaixo dela e o Enquadrar a respeita', async ({ page }) => {
  await openBossMission(page, { reduceMotion: true });
  await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), MISSION_FIXTURES['delivery-app/great']!);
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.mission != null)).toBe(true);
  await releaseHorde(page, 1);
  await page.getByTestId('boss-intro-go').click();
  await expect(page.getByTestId('boss-bar')).toBeVisible();
  const covered = () =>
    page.evaluate(() => {
      const b = document.querySelector('[data-testid="boss-bar"]')!.getBoundingClientRect();
      return [...document.querySelectorAll<HTMLElement>('.sdq-node[data-node-id]')]
        .filter((n) => {
          const r = n.getBoundingClientRect();
          return r.left < b.right - 1 && b.left < r.right - 1 && r.top < b.bottom - 1 && b.top < r.bottom - 1;
        })
        .map((n) => n.dataset.nodeId);
    });
  await expect.poll(covered).toEqual([]);
  await page.evaluate(() => document.querySelector<HTMLButtonElement>('[data-testid="canvas-fit"]')!.click());
  await expect.poll(covered).toEqual([]);
});

test('cartão de fim do chefe: nenhum botão fica sozinho numa linha ao lado de espaço vazio', async ({ page }) => {
  await openBossMission(page, { reduceMotion: true });
  await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), MISSION_FIXTURES['delivery-app/great']!);
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.mission != null)).toBe(true);
  await releaseHorde(page, 5);
  await page.getByTestId('boss-intro-go').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.boss?.status), { timeout: 20_000 }).toBe('won');
  await expect(page.getByTestId('boss-end')).toBeVisible();
  const rows = await page.evaluate(() => {
    const actions = document.querySelector('[data-testid="boss-end"] .sdq-boss-end__actions')!;
    const a = actions.getBoundingClientRect();
    const byRow = new Map<number, { left: number; right: number; n: number }>();
    for (const b of actions.querySelectorAll('button')) {
      const r = b.getBoundingClientRect();
      const row = byRow.get(Math.round(r.top)) ?? { left: Infinity, right: -Infinity, n: 0 };
      byRow.set(Math.round(r.top), { left: Math.min(row.left, r.left), right: Math.max(row.right, r.right), n: row.n + 1 });
    }
    return [...byRow.values()].map((row) => ({ n: row.n, fills: row.right - row.left >= a.width * 0.9 }));
  });
  for (const row of rows) if (row.n === 1) expect(row.fills).toBe(true);
});
