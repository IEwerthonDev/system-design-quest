import { expect, test, type Page } from '@playwright/test';

/**
 * Convite "me segue no X" (AD-127): no máximo uma vez por dia de calendário, nunca mais depois de Seguir; 4 s depois
 * de carregar (8 s na página compartilhada), nunca por cima do tour ou de uma onda do Ultimato. O convite carrega
 * depois do `load`, então cada teste espera o estado publicado (`booted`) antes de adiantar o relógio. Os outros e2e rodam
 * com `VITE_FOLLOW_X=off`; aqui a chave `sdq-follow-x-e2e=on` liga o convite. O tempo é o relógio do Playwright.
 */
const DAY1 = new Date(2026, 11, 9, 10, 0, 0);
const DAY2 = new Date(2026, 11, 10, 9, 0, 0);
const SLUG = 'folX1270';

const design = {
  v: 1,
  problemId: 'url-shortener',
  title: 'Convite do e2e',
  graph: {
    nodes: [
      { id: 'c', type: 'client_web', label: 'Usuários', position: { x: 0, y: 0 } },
      { id: 'l', type: 'load_balancer', label: 'Balanceador', position: { x: 300, y: 0 } },
      { id: 'a', type: 'app_server', label: 'API', position: { x: 600, y: 0 } },
    ],
    edges: [
      { id: 'e1', from: 'c', to: 'l', direction: 'forward' },
      { id: 'e2', from: 'l', to: 'a', direction: 'forward' },
    ],
  },
  notes: [{ id: 'n1', anchor: { kind: 'node', id: 'l' }, text: 'Balanceia as réplicas.' }],
};

const followX = (page: Page) => page.evaluate(() => window.__GAME_STATE__?.followX ?? null);
const modal = (page: Page) => page.getByTestId('follow-x-modal');
/** O convite carrega depois do `load` (import dinâmico): só adiante o relógio quando ele já publicou o estado. */
const booted = (page: Page) => expect.poll(() => followX(page)).not.toBeNull();

async function setup(page: Page, at = DAY1): Promise<void> {
  await page.clock.install({ time: at });
  await page.addInitScript(() => {
    window.localStorage.setItem('sdq-intro-seen', '1');
    window.localStorage.setItem('sdq-follow-x-e2e', 'on');
  });
  /* nada sai para o X de verdade */
  await page.context().route('https://x.com/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>X</title>' }));
}

async function noHorizontalScroll(page: Page): Promise<void> {
  const { scroll, width } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: window.innerWidth }));
  expect(scroll).toBeLessThanOrEqual(width);
}

test('aparece 4 s depois de carregar, uma vez por dia; Esc fecha e devolve o foco; reaparece no dia seguinte', { tag: '@smoke' }, async ({ page }) => {
  await setup(page);
  await page.goto('/');
  await expect.poll(() => followX(page)).toEqual({ open: false, reason: 'waiting' });
  await page.clock.runFor(3000);
  await expect(modal(page)).toHaveCount(0);
  await page.clock.runFor(1500);
  await expect(modal(page)).toBeVisible();
  expect(await followX(page)).toEqual({ open: true, reason: 'first-visit' });
  await expect(modal(page)).toHaveAttribute('aria-modal', 'true');
  await expect(modal(page)).toContainText('Seguir @Sr_Ewerth0n no X');
  await expect(page.getByTestId('follow-x-follow')).toHaveAttribute('href', 'https://x.com/intent/follow?screen_name=Sr_Ewerth0n');
  await expect(page.getByTestId('follow-x-follow')).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(page.getByTestId('follow-x-follow')).toHaveAttribute('target', '_blank');
  // foco preso: Tab não sai do modal
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('[data-testid="follow-x-modal"]'))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(modal(page)).toHaveCount(0);
  expect(await followX(page)).toEqual({ open: false, reason: 'closed' });

  // mesmo dia, depois de recarregar: não volta
  await page.reload();
  await booted(page);
  await page.clock.runFor(10_000);
  await expect(modal(page)).toHaveCount(0);
  expect(await followX(page)).toEqual({ open: false, reason: 'shown-today' });

  // dia seguinte: volta
  await page.clock.setSystemTime(DAY2);
  await page.reload();
  await booted(page);
  await page.clock.runFor(4500);
  await expect(modal(page)).toBeVisible();
  expect(await followX(page)).toEqual({ open: true, reason: 'new-day' });
});

test('clicar fora e no × fecham; depois de Seguir (nova aba) nunca mais aparece', { tag: '@smoke' }, async ({ page }) => {
  await setup(page);
  await page.goto('/en');
  await booted(page);
  await page.clock.runFor(4500);
  await expect(modal(page)).toBeVisible();
  await expect(modal(page)).toContainText('Follow @Sr_Ewerth0n on X');
  await page.mouse.click(5, 5);
  await expect(modal(page)).toHaveCount(0);

  await page.clock.setSystemTime(DAY2);
  await page.reload();
  await booted(page);
  await page.clock.runFor(4500);
  await expect(modal(page)).toBeVisible();
  const close = (await page.getByTestId('follow-x-close').boundingBox())!;
  expect(close.width).toBeGreaterThanOrEqual(44);
  expect(close.height).toBeGreaterThanOrEqual(44);
  await page.getByTestId('follow-x-close').click();
  await expect(modal(page)).toHaveCount(0);

  await page.clock.setSystemTime(new Date(2026, 11, 11, 9));
  await page.reload();
  await booted(page);
  await page.clock.runFor(4500);
  await expect(modal(page)).toBeVisible();
  const popup = page.waitForEvent('popup');
  await page.getByTestId('follow-x-follow').click();
  const tab = await popup;
  expect(tab.url()).toContain('x.com/intent/follow?screen_name=Sr_Ewerth0n');
  await tab.close();
  await expect(modal(page)).toHaveCount(0);
  expect(await followX(page)).toEqual({ open: false, reason: 'follow-clicked' });

  for (const day of [new Date(2026, 11, 12, 9), new Date(2027, 2, 1, 9)]) {
    await page.clock.setSystemTime(day);
    await page.reload();
    await booted(page);
    await page.clock.runFor(10_000);
    await expect(modal(page)).toHaveCount(0);
    expect(await followX(page)).toEqual({ open: false, reason: 'followed' });
  }
});

test('na página compartilhada só depois de 8 s; com o tour aberto espera ele fechar', async ({ page }) => {
  await setup(page);
  await page.route('**/api/share?slug=*', (route) => route.fulfill({ json: { slug: SLUG, design } }));
  await page.goto(`/play?d=${SLUG}`);
  await booted(page);
  await expect(page.getByTestId('shared-view')).toBeVisible();
  await page.clock.runFor(5000);
  await expect(modal(page)).toHaveCount(0);
  await page.clock.runFor(3500);
  await expect(modal(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(modal(page)).toHaveCount(0);

  // outro dia: o tour aberto segura o convite até fechar
  await page.clock.setSystemTime(DAY2);
  await page.reload();
  await booted(page);
  await expect(page.getByTestId('shared-view')).toBeVisible();
  await page.getByTestId('shared-tour').click();
  await expect(page.getByTestId('note-reader')).toBeVisible();
  await page.clock.runFor(15_000);
  await expect(modal(page)).toHaveCount(0);
  expect(await followX(page)).toEqual({ open: false, reason: 'busy' });
  await page.getByTestId('note-reader-close').click();
  await page.clock.runFor(1000);
  await expect(modal(page)).toBeVisible();
});

test('não abre durante uma onda do Ultimato', async ({ page }) => {
  await setup(page);
  await page.addInitScript(() => {
    window.localStorage.setItem('sdq-ultimato-intro-count', '9');
    window.localStorage.setItem('sdq-e2e-wave-ms', '24000');
  });
  await page.goto('/play?ultimato=123');
  await booted(page);
  test.skip(!(await page.getByTestId('rogue-hud').waitFor({ timeout: 10_000 }).then(() => true, () => false)), 'Ultimato desligado neste build (VITE_ULTIMATUM_ENABLED)');
  expect((await followX(page))?.open).toBe(false);
  await page.getByTestId('rogue-start-wave').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.rogue?.status)).toBe('wave');
  await page.clock.runFor(6000);
  expect(await page.evaluate(() => window.__GAME_STATE__.rogue?.status)).toBe('wave');
  await expect(modal(page)).toHaveCount(0);
  expect(await followX(page)).toEqual({ open: false, reason: 'busy' });
});

for (const { width, height, touch } of [
  { width: 390, height: 844, touch: true },
  { width: 844, height: 390, touch: true },
  { width: 820, height: 1180, touch: false },
  { width: 1440, height: 900, touch: false },
] as const) {
  test.describe(`${width}×${height}`, () => {
    test.use({ viewport: { width, height }, ...(touch ? { isMobile: true, hasTouch: true } : {}) });

    test('modal inteiro na tela, sem rolagem lateral e botões ≥ 44 px', async ({ page }) => {
      await setup(page);
      await page.goto('/');
      await booted(page);
      await page.clock.runFor(4500);
      await expect(modal(page)).toBeVisible();
      await noHorizontalScroll(page);
      const box = (await modal(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      for (const id of ['follow-x-follow', 'follow-x-later', 'follow-x-close']) {
        const b = (await page.getByTestId(id).boundingBox())!;
        expect(b.height, id).toBeGreaterThanOrEqual(44);
        expect(b.width, id).toBeGreaterThanOrEqual(44);
        expect(b.x + b.width, id).toBeLessThanOrEqual(width);
        expect(b.y + b.height, id).toBeLessThanOrEqual(height);
      }
    });
  });
}
