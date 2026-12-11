import { expect, test, type Page } from '@playwright/test';

/** Arrastar uma runa do Grimório para o canvas solta mesmo onde há camada por cima (AD-145). */

async function openMission(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('sdq-intro-seen', '1');
      window.localStorage.setItem('sdq-progress', JSON.stringify({ v: 2, quests: { 'url-shortener': { problemId: 'url-shortener', bestScore: 90, bestVerdict: 'PASS', bestXp: 90, updatedAt: '2026-12-01T00:00:00.000Z', modes: ['study'], locales: ['pt-BR'], firstPassAt: '2026-12-01T00:00:00.000Z', sealed: true } }, incidents: {}, achievements: {}, counters: { comparisons: 0, survivedEvents: [] } }));
    } catch {
      /* sandboxed frame */
    }
  });
  await page.goto('/play');
  await page.getByTestId('problem-study-rate-limiter').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  await expect(page.getByTestId('canvas-hud')).toBeVisible();
}

async function dragToPoint(page: Page, from: ReturnType<Page['locator']>, x: number, y: number) {
  const b = (await from.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 8 });
  await page.mouse.up();
}

const nodeCount = (page: Page) => page.evaluate(() => window.__GAME_STATE__.graph.nodes.length);

/** Primeira runa destrancada do Grimório. */
const freeRune = (page: Page) => page.locator('[data-testid="component-palette"] [data-component-type]:not([aria-disabled="true"])').first();

test.describe('Grimório → canvas: soltar a runa', () => {
  test('soltar sobre o cartão de combate (camada fixa por cima do canvas) cria a peça no ponto', async ({ page }) => {
    await openMission(page);
    const intro = page.getByTestId('combat-intro');
    await expect(intro).toBeVisible();
    const before = await nodeCount(page);
    const rune = freeRune(page);
    const type = await rune.getAttribute('data-component-type');
    /* o cartão fica no meio de baixo da tela, dentro do retângulo do canvas */
    const box = (await intro.boundingBox())!;
    const canvas = (await page.getByTestId('blueprint-canvas').boundingBox())!;
    expect(box.x).toBeGreaterThan(canvas.x);
    expect(box.y + box.height / 2).toBeLessThan(canvas.y + canvas.height);
    await rune.dragTo(intro, { targetPosition: { x: 40, y: Math.min(20, box.height / 2) } });
    await expect.poll(() => nodeCount(page)).toBe(before + 1);
    const added = await page.evaluate(() => window.__GAME_STATE__.graph.nodes.at(-1)!.type);
    expect(added).toBe(type);
  });

  test('soltar sobre um aviso fixo por cima do canvas também cria a peça', async ({ page }) => {
    await openMission(page);
    for (const id of ['combat-intro-close', 'rune-unlock-close']) await page.getByTestId(id).click({ timeout: 2000 }).catch(() => undefined);
    /* aviso com o mesmo papel e a mesma camada dos avisos do canvas (app-notice, z 14) */
    const point = await page.evaluate(() => {
      const r = document.querySelector('[data-testid="blueprint-canvas"]')!.getBoundingClientRect();
      const n = document.createElement('div');
      n.className = 'sdq-app-notice sdq-app-notice--canvas';
      n.setAttribute('role', 'status');
      n.setAttribute('data-testid', 'fake-toast');
      n.textContent = 'Aviso';
      n.style.cssText = `position:fixed;left:${r.left + r.width / 2 - 150}px;top:${r.top + 80}px;width:300px;height:60px;z-index:14;background:#222`;
      document.body.append(n);
      return { x: r.left + r.width / 2, y: r.top + 110 };
    });
    const before = await nodeCount(page);
    await dragToPoint(page, freeRune(page), point.x, point.y);
    await expect.poll(() => nodeCount(page)).toBe(before + 1);
  });

  test('soltar no canvas livre cria a peça', async ({ page }) => {
    await openMission(page);
    for (const id of ['combat-intro-close', 'rune-unlock-close']) await page.getByTestId(id).click({ timeout: 2000 }).catch(() => undefined);
    const before = await nodeCount(page);
    await freeRune(page).dragTo(page.getByTestId('blueprint-canvas'), { targetPosition: { x: 500, y: 200 } });
    await expect.poll(() => nodeCount(page)).toBe(before + 1);
  });

  test('durante o arraste o canvas mostra a área de soltura e solta fora dele não cria peça', async ({ page }) => {
    await openMission(page);
    await page.getByTestId('combat-intro-close').click({ timeout: 2000 }).catch(() => undefined);
    const canvas = page.getByTestId('blueprint-canvas');
    const rune = freeRune(page);
    const runeBox = (await rune.boundingBox())!;
    const canvasBox = (await canvas.boundingBox())!;
    await page.mouse.move(runeBox.x + runeBox.width / 2, runeBox.y + runeBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 3, { steps: 8 });
    await expect(canvas).toHaveAttribute('data-drop-active', 'true');
    const outline = await canvas.evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).not.toBe('none');
    await page.mouse.up();
    await expect(canvas).not.toHaveAttribute('data-drop-active', 'true');

    const before = await nodeCount(page);
    /* solta sobre o próprio Grimório: não é drop */
    await rune.dragTo(page.getByTestId('component-palette'), { targetPosition: { x: 10, y: 10 } });
    await expect(canvas).not.toHaveAttribute('data-drop-active', 'true');
    expect(await nodeCount(page)).toBe(before);
  });
});
