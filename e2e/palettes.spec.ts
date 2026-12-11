import { expect, test, type Page } from '@playwright/test';

/** Paletas (AD-144): estado no <html> e o token resolvido no fundo do canvas, não pixel. */
const PARCHMENT_ABYSS = '#ebe2cd';
const AMETHYST_ABYSS = '#0a0810';

const rgb = (hex: string): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

const palette = (page: Page) => page.evaluate(() => document.documentElement.dataset.palette ?? null);
const canvasBg = (page: Page) => page.getByTestId('blueprint-canvas').evaluate((el) => getComputedStyle(el).backgroundColor);

async function openLab(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/play');
  await page.getByTestId('library-sandbox-cta').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
}

async function openSettings(page: Page): Promise<void> {
  await page.getByTestId('canvas-more').click();
  await page.getByTestId('settings-open').click();
  await expect(page.getByTestId('settings-palette')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
});

test('Pergaminho escolhida no Laboratório troca ao vivo e volta depois de recarregar', { tag: '@smoke' }, async ({ page }) => {
  await openLab(page);
  expect(await canvasBg(page)).toBe(rgb(AMETHYST_ABYSS));
  await openSettings(page);
  await page.locator('[data-palette-option="parchment"]').click();
  await expect.poll(() => palette(page)).toBe('parchment');
  await expect.poll(() => canvasBg(page)).toBe(rgb(PARCHMENT_ABYSS));
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light');

  await page.reload();
  await expect(page.getByTestId('blueprint-canvas')).toBeVisible();
  expect(await palette(page)).toBe('parchment');
  await expect.poll(() => canvasBg(page)).toBe(rgb(PARCHMENT_ABYSS));
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sdq-user-preferences') ?? '{}').palette)).toBe('parchment');
});

test('o seletor anda com as setas do teclado e o modo daltônico liga junto com a paleta', async ({ page }) => {
  await openLab(page);
  await openSettings(page);
  await page.getByTestId('settings-palette-amethyst').focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => palette(page)).toBe('parchment');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => palette(page)).toBe('obsidian');
  await page.getByTestId('settings-cvd-toggle').check();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.states)).toBe('cvd');
  const ok = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--g-ok').trim());
  expect(ok).toBe('#5cc8ff');
});

test('Ctrl+K troca a paleta pelo nome', async ({ page }) => {
  await openLab(page);
  await page.getByTestId('blueprint-canvas').click({ position: { x: 20, y: 20 } });
  await page.keyboard.press('Control+k');
  await page.keyboard.type('Vigília');
  await page.keyboard.press('Enter');
  await expect.poll(() => palette(page)).toBe('vigil');
});

test('com prefers-contrast: more e sem escolha, entra a Obsidiana', async ({ page }) => {
  await page.emulateMedia({ contrast: 'more' } as Parameters<Page['emulateMedia']>[0]);
  await openLab(page);
  expect(await palette(page)).toBeNull();
  expect(await canvasBg(page)).toBe(rgb('#000000'));
});

test('o link compartilhado usa a paleta de quem vê', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('sdq-user-preferences', JSON.stringify({ palette: 'parchment' })));
  await page.route('**/api/share?slug=*', (route) =>
    route.fulfill({
      json: {
        slug: 'abcDEF12',
        design: { v: 1, problemId: 'url-shortener', title: 'Link do e2e', graph: { nodes: [{ id: 'c', type: 'client_web', label: 'Web', position: { x: 0, y: 0 } }], edges: [] } },
      },
    }),
  );
  await page.goto('/play?d=abcDEF12');
  await expect(page.getByTestId('shared-view')).toBeVisible();
  expect(await palette(page)).toBe('parchment');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--g-abyss').trim())).toBe(PARCHMENT_ABYSS);
});
