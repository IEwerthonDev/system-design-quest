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
      const r = el.getBoundingClientRect();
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
