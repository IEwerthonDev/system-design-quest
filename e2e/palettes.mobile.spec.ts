import { expect, test } from '@playwright/test';

/** Seletor de paletas no toque (AD-144): alvos ≥ 44 px, sem rolagem lateral e a escolha funciona com toque. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
});

test('no toque o seletor de paletas é usável: alvos de 44 px, sem rolagem lateral, escolha por toque', async ({ page }) => {
  await page.goto('/play');
  await page.getByTestId('library-sandbox-cta').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  await page.getByTestId('canvas-more').click();
  await page.getByTestId('settings-open').click();
  const panel = page.getByTestId('settings-panel');
  await expect(page.getByTestId('settings-palette')).toBeVisible();

  const box = await panel.boundingBox();
  const vw = page.viewportSize()!.width;
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(vw + 0.5);
  /* o que segura o painel cabe na altura da tela (rola por dentro), também com o celular deitado */
  const holder = await panel.evaluate((el) => (el.closest('.sdq-cv-menu') ?? el).getBoundingClientRect().toJSON() as DOMRect);
  expect(holder.y).toBeGreaterThanOrEqual(0);
  expect(holder.y + holder.height).toBeLessThanOrEqual(page.viewportSize()!.height + 0.5);
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  const small = await panel.evaluate((root) => {
    const targets = root.querySelectorAll<HTMLElement>('.sdq-palette-card, select, input[type="search"], .sdq-settings-palette__surprise');
    return [...targets]
      .filter((el) => el.offsetParent !== null)
      .map((el) => ({ el: el.dataset.paletteOption ?? el.dataset.testid ?? el.tagName, h: el.getBoundingClientRect().height }))
      .filter((t) => t.h < 44);
  });
  expect(small).toEqual([]);

  const card = page.locator('[data-palette-option="willow"]');
  await card.scrollIntoViewIfNeeded();
  await card.tap();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.palette)).toBe('willow');
});
