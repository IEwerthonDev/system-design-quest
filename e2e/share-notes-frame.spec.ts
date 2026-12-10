import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/**
 * Enquadramento do link com notas (correção do AD-126): o desenho do PoE 2 tem notas soltas sem posição, que vão
 * para uma coluna à esquerda das peças. No celular em pé os marcadores 1, 2, 12 e 13 ficavam meio cortados na borda
 * esquerda porque o enquadramento só olhava as peças. `/api/share*` mockado como no share-link.spec.
 */
const SLUG = 'poe2Fram';
const FIXTURES = join(__dirname, '..', 'libs', 'shared', 'src', 'share', 'fixtures');
const graph = JSON.parse(readFileSync(join(FIXTURES, 'poe2-1.0.json'), 'utf8')) as unknown;
const fixtureNotes = (JSON.parse(readFileSync(join(FIXTURES, 'poe2-notas.json'), 'utf8')) as Record<string, unknown[]>)['poe2-1.0'] ?? [];
/* o link de produção tem 13 notas, 4 delas soltas: a 13ª é mais uma solta no fim */
const notes = [...fixtureNotes, { id: 'extra-solta', anchor: { kind: 'free' }, text: 'Mais uma nota solta, sem posição.' }];
const design = { v: 1, problemId: '__sandbox__', title: 'PoE 2 no 1.0', graph, notes };

type Rect = { left: number; top: number; right: number; bottom: number };

async function mockShared(page: Page): Promise<void> {
  await page.route('**/api/share?slug=*', (route) => route.fulfill({ json: { slug: SLUG, design } }));
}

/** AD-137: marcadores (o papel ou o ponto que aparece) que cobrem o nome de alguma peça. */
async function markersOnNames(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const names = [...document.querySelectorAll<HTMLElement>('.sdq-node__label')].map((el) => ({ el, r: el.getBoundingClientRect() }));
    const bad: string[] = [];
    document.querySelectorAll<HTMLElement>('[data-testid="note-marker"]').forEach((m, i) => {
      const shown = m.querySelector<HTMLElement>(m.classList.contains('sdq-note-marker--dot') ? '.sdq-note-dot' : '.sdq-postit')!;
      const r = shown.getBoundingClientRect();
      for (const { el, r: n } of names) {
        if (r.left < n.right - 1 && n.left < r.right - 1 && r.top < n.bottom - 1 && n.top < r.bottom - 1) bad.push(`#${i + 1} cobre "${el.textContent}"`);
      }
    });
    return bad;
  });
}

const dotCount = (page: Page) => page.locator('.sdq-note-marker--dot').count();
const zoomOf = (page: Page) => page.evaluate(() => window.__GAME_STATE__.canvasView?.zoom ?? 0);

/** Um passo da roda (+0,1 de zoom) sobre o canvas; espera o zoom mudar no estado. */
async function zoomInOnce(page: Page): Promise<void> {
  const before = await zoomOf(page);
  await page.mouse.wheel(0, -100);
  await expect.poll(() => zoomOf(page)).toBeGreaterThan(before);
}

/** Marcadores que não estão inteiros no viewport ou que encostam num painel/folha (`data-canvas-occluder`). */
async function badMarkers(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const occluders: Rect[] = [...document.querySelectorAll<HTMLElement>('[data-canvas-occluder]')]
      .filter((el) => !el.hidden && el.getClientRects().length > 0)
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0);
    const bad: string[] = [];
    document.querySelectorAll<HTMLElement>('[data-testid="note-marker"]').forEach((el, i) => {
      /* o que aparece: o post-it, ou o ponto (AD-137; o botão de 46 px em volta do ponto é só área de toque) */
      const shown = el.classList.contains('sdq-note-marker--dot') ? el.querySelector('.sdq-note-dot') : el;
      const r = shown!.getBoundingClientRect();
      const label = `#${i + 1} (${Math.round(r.left)},${Math.round(r.top)})-(${Math.round(r.right)},${Math.round(r.bottom)})`;
      if (r.left < 0 || r.top < 0 || r.right > vw || r.bottom > vh) bad.push(`${label} fora do viewport ${vw}×${vh}`);
      for (const o of occluders) {
        if (r.left < o.right && r.right > o.left && r.top < o.bottom && r.bottom > o.top) bad.push(`${label} sob um painel`);
      }
    });
    return bad;
  });
}

const sizes = [
  { width: 390, height: 844, touch: true },
  { width: 844, height: 390, touch: true },
  { width: 820, height: 1180, touch: false },
  { width: 1440, height: 900, touch: false },
] as const;

for (const { width, height, touch } of sizes) {
  test.describe(`${width}×${height}${touch ? ' (toque)' : ''}`, () => {
    test.use({ viewport: { width, height }, ...(touch ? { isMobile: true, hasTouch: true } : {}) });

    test.beforeEach(async ({ page }) => {
      await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
    });

    test('link do PoE 2: todos os marcadores inteiros na tela e fora do painel, no só-leitura e no Enquadrar', async ({ page }) => {
      await mockShared(page);
      await page.goto(`/play?d=${SLUG}`);
      await expect(page.getByTestId('shared-view')).toBeVisible();
      await expect(page.getByTestId('note-marker')).toHaveCount(13);
      await expect.poll(() => badMarkers(page)).toEqual([]);

      // Enquadrar de novo (botão da barra) mantém tudo à vista
      const fit = page.getByTestId('canvas-fit');
      if (await fit.isVisible()) {
        await fit.click();
        await expect.poll(() => badMarkers(page)).toEqual([]);
      }

      // abrir e fechar o tour reenquadra sem cortar os marcadores
      await page.getByTestId('shared-tour').click();
      await expect(page.getByTestId('note-reader')).toBeVisible();
      await page.getByTestId('note-reader-close').click();
      await expect(page.getByTestId('note-reader')).toBeHidden();
      await expect.poll(() => badMarkers(page)).toEqual([]);
    });
  });
}

test.describe('AD-137: marcador que se adapta ao zoom', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
    await mockShared(page);
  });

  test.describe('390×844 (toque)', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test('enquadrado: pontos que não cobrem nome de peça nem roubam o toque do cartão; com zoom os post-its numerados voltam', { tag: '@smoke' }, async ({ page }) => {
      await page.goto(`/play?d=${SLUG}`);
      await expect(page.getByTestId('note-marker')).toHaveCount(13);
      await expect.poll(() => dotCount(page)).toBe(13);
      await expect.poll(() => markersOnNames(page)).toEqual([]);
      // o nome de cada peça recebe o toque (o ponto fica abaixo dos cartões)
      const stolen = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.sdq-node__label')].filter((l) => {
          const r = l.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return hit?.closest('[data-testid="note-marker"]') != null;
        }).length,
      );
      expect(stolen).toBe(0);
      // a área de toque do ponto continua com 44 px ou mais e tocar nele abre a nota
      const first = page.getByTestId('note-marker').first();
      const box = (await first.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      const dot = (await first.locator('.sdq-note-dot').boundingBox())!;
      await page.touchscreen.tap(dot.x + dot.width / 2, dot.y + dot.height / 2);
      await expect(page.getByTestId('note-reader-count')).toHaveText('1 / 13');
      await page.getByTestId('note-reader-close').click();
      await expect(page.getByTestId('note-reader')).toBeHidden();

      // zoom: o vão cresce e os post-its numerados voltam, ainda fora dos nomes
      const canvas = (await page.getByTestId('blueprint-canvas').boundingBox())!;
      await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + 120);
      for (let i = 0; i < 12 && (await dotCount(page)) > 0; i++) {
        await zoomInOnce(page);
      }
      await expect.poll(() => dotCount(page)).toBe(0);
      await expect(page.getByTestId('note-marker').first().locator('.sdq-postit')).toHaveText('1');
      await expect.poll(() => markersOnNames(page)).toEqual([]);
    });

    test('Tab percorre as notas na ordem do tour também no modo ponto', async ({ page }) => {
      await page.goto(`/play?d=${SLUG}`);
      await expect.poll(() => dotCount(page)).toBe(13);
      await page.getByTestId('note-marker').first().focus();
      const order: string[] = [];
      for (let i = 0; i < 13; i++) {
        order.push(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')?.match(/\d+/)?.[0] ?? ''));
        await page.keyboard.press('Tab');
      }
      expect(order).toEqual(Array.from({ length: 13 }, (_, i) => String(i + 1)));
    });
  });

  test.describe('1440×900', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('enquadrado e com zoom: nenhum marcador (post-it ou ponto) cobre o nome de uma peça', async ({ page }) => {
      await page.goto(`/play?d=${SLUG}`);
      await expect(page.getByTestId('note-marker')).toHaveCount(13);
      await expect.poll(() => markersOnNames(page)).toEqual([]);
      const canvas = (await page.getByTestId('blueprint-canvas').boundingBox())!;
      await page.mouse.move(canvas.x + canvas.width * 0.6, canvas.y + canvas.height / 2);
      for (let i = 0; i < 8; i++) {
        await zoomInOnce(page);
        await expect.poll(() => markersOnNames(page)).toEqual([]);
      }
    });
  });
});
