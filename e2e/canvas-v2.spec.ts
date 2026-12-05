import { expect, test, type Page } from '@playwright/test';

async function openMission(page: Page, width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('sdq-intro-seen', '1');
    } catch {
      /* sandboxed frame */
    }
  });
  await page.goto('/');
  await page.getByTestId('problem-study-rate-limiter').click();
  await page.getByTestId('briefing-start').click();
  await page.getByTestId('requirements-advance').click();
  if (await page.getByTestId('requirements-advance').isVisible()) await page.getByTestId('requirements-advance').click();
  await expect(page.getByTestId('canvas-hud')).toBeVisible();
}

const nodeCount = (page: Page) => page.evaluate(() => window.__GAME_STATE__.graph.nodes.length);
const view = (page: Page) => page.evaluate(() => window.__GAME_STATE__.canvasView!);

async function seed(page: Page) {
  await page.evaluate(() => {
    const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__;
    bp.setGraph({
      nodes: [
        { id: 'c', type: 'client_web', label: 'Web', position: { x: 40, y: 200 }, replicas: 1 },
        { id: 'gw', type: 'api_gateway', label: 'Portão', position: { x: 320, y: 200 }, replicas: 2 },
        { id: 'app', type: 'app_server', label: 'App Server', position: { x: 600, y: 200 }, replicas: 2 },
      ],
      edges: [
        { id: 'e1', from: 'c', to: 'gw', direction: 'forward' },
        { id: 'e2', from: 'gw', to: 'app', direction: 'forward' },
      ],
      simulation: bp.getGraph().simulation,
    });
  });
}

test.describe('canvas v2: mundo em cima, mão embaixo', () => {
  test('/ foca a busca do Grimório, busca por uso acha o Rate Limiter e Enter adiciona', async ({ page }) => {
    await openMission(page);
    await page.getByTestId('blueprint-canvas').click({ position: { x: 20, y: 20 } });
    await page.keyboard.press('/');
    await expect(page.getByTestId('palette-search')).toBeFocused();
    await page.keyboard.type('contador');
    await expect(page.locator('[data-palette-origin="search"]').first()).toHaveAttribute('data-component-type', 'rate_limiter');
    const before = await nodeCount(page);
    await page.keyboard.press('Enter');
    expect(await nodeCount(page)).toBe(before + 1);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('palette-search')).toHaveValue('');
  });

  test('Sugeridos pra esta missão aparece no topo do Grimório', async ({ page }) => {
    await openMission(page);
    await expect(page.getByTestId('palette-suggested').locator('[data-component-type="rate_limiter"]')).toBeVisible();
  });

  test('Ctrl+K abre os comandos e adiciona um componente pelo nome do uso', async ({ page }) => {
    await openMission(page);
    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('command-input')).toBeFocused();
    await page.keyboard.type('fila');
    const before = await nodeCount(page);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('command-palette')).toBeHidden();
    expect(await nodeCount(page)).toBe(before + 1);
  });

  test('atalhos M, L, 1/2/3, ], Ctrl+B, Shift+Enter e ? funcionam e não disparam digitando', async ({ page }) => {
    await openMission(page);
    await seed(page);
    await page.getByTestId('blueprint-canvas').click({ position: { x: 20, y: 20 } });

    await page.keyboard.press('m');
    await expect(page.getByTestId('canvas-minimap')).toBeVisible();
    await page.keyboard.press('m');
    await expect(page.getByTestId('canvas-minimap')).toBeHidden();

    await page.keyboard.press('l');
    expect((await view(page)).locked).toBe(true);
    await expect(page.getByTestId('canvas-lock')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('l');
    expect((await view(page)).locked).toBe(false);

    await page.keyboard.press('2');
    await expect(page.getByTestId('canvas-mode-disaster')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('canvas-tab-chaos')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('3');
    await expect(page.getByTestId('diagram-view')).toBeVisible();
    await expect(page.getByTestId('diagram-code')).toContainText('flowchart LR');
    await page.keyboard.press('1');
    await expect(page.getByTestId('diagram-view')).toBeHidden();
    await expect(page.getByTestId('canvas-mode-design')).toHaveAttribute('aria-pressed', 'true');

    const panel = page.getByTestId('canvas-panel');
    const wide = (await panel.boundingBox())!.width;
    await page.keyboard.press(']');
    expect((await panel.boundingBox())!.width).toBeLessThan(wide);
    await page.keyboard.press(']');
    expect((await panel.boundingBox())!.width).toBe(wide);

    await expect(page.getByTestId('component-palette')).toBeVisible();
    await page.keyboard.press('Control+b');
    await expect(page.getByTestId('component-palette')).toBeHidden();
    await page.keyboard.press('Control+b');
    await expect(page.getByTestId('component-palette')).toBeVisible();

    await page.keyboard.press('Shift+Enter');
    expect(await page.evaluate(() => window.__GAME_STATE__.graph.simulation?.running)).toBe(true);
    await page.keyboard.press('Shift+Enter');
    expect(await page.evaluate(() => window.__GAME_STATE__.graph.simulation?.running)).toBe(false);

    await page.keyboard.press('Shift+?');
    await expect(page.getByTestId('canvas-shortcuts')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('canvas-shortcuts')).toBeHidden();

    await page.getByTestId('sim-rps').click();
    await page.keyboard.type('m2l');
    await expect(page.getByTestId('canvas-minimap')).toBeHidden();
    expect((await view(page)).locked).toBe(false);
    await expect(page.getByTestId('canvas-mode-design')).toHaveAttribute('aria-pressed', 'true');
  });

  test('roda do mouse aproxima no cursor; espaço + arrastar e botão do meio movem a vista', async ({ page }) => {
    await openMission(page);
    await seed(page);
    const canvas = (await page.getByTestId('blueprint-canvas').boundingBox())!;
    const cx = canvas.x + canvas.width * 0.7;
    const cy = canvas.y + canvas.height * 0.4;
    const worldUnder = async () => {
      const v = await view(page);
      return { x: (cx - canvas.x - v.panX) / v.zoom, y: (cy - canvas.y - v.panY) / v.zoom };
    };
    const before = await worldUnder();
    const z0 = (await view(page)).zoom;
    await page.mouse.move(cx, cy);
    await page.mouse.wheel(0, -100);
    await expect.poll(async () => (await view(page)).zoom).toBeCloseTo(z0 + 0.1, 2);
    const after = await worldUnder();
    expect(after.x).toBeCloseTo(before.x, 0);
    expect(after.y).toBeCloseTo(before.y, 0);
    await expect(page.getByTestId('canvas-zoom-value')).toHaveText(`${Math.round((z0 + 0.1) * 100)}%`);

    const p0 = await view(page);
    await page.keyboard.down('Space');
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 80, cy + 40, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up('Space');
    const p1 = await view(page);
    expect(Math.round(p1.panX - p0.panX)).toBe(80);
    expect(Math.round(p1.panY - p0.panY)).toBe(40);

    const node = page.locator('.sdq-node').first();
    const nb = (await node.boundingBox())!;
    const posBefore = await page.evaluate(() => window.__GAME_STATE__.graph.nodes[0]!.position);
    await page.mouse.move(nb.x + 30, nb.y + 20);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(nb.x - 30, nb.y + 20, { steps: 4 });
    await page.mouse.up({ button: 'middle' });
    const p2 = await view(page);
    expect(Math.round(p2.panX - p1.panX)).toBe(-60);
    expect(await page.evaluate(() => window.__GAME_STATE__.graph.nodes[0]!.position)).toEqual(posBefore);
  });

  for (const [w, h] of [
    [1440, 900],
    [1280, 800],
    [1180, 820],
  ]) {
    test(`${w}px: faixa da mão inteira, dica de atalhos sem corte`, async ({ page }) => {
      await openMission(page, w, h);
      const hand = (await page.getByTestId('canvas-hand').boundingBox())!;
      const canvas = (await page.getByTestId('blueprint-canvas').boundingBox())!;
      expect(hand.y).toBeGreaterThanOrEqual(canvas.y + canvas.height - 1);
      for (const id of ['canvas-undo', 'canvas-redo', 'canvas-map', 'canvas-zoom-value', 'canvas-fit', 'canvas-lock']) {
        const b = (await page.getByTestId(id).boundingBox())!;
        expect(b, id).not.toBeNull();
        expect(b.x + b.width, id).toBeLessThanOrEqual(hand.x + hand.width + 1);
      }
      const cut = await page.getByTestId('canvas-hand-hint').evaluate((el) => el.scrollHeight - el.clientHeight);
      expect(cut).toBeLessThanOrEqual(0);
    });
  }

  test('1180 simulando: o Grimório recolhe e o desenho é reenquadrado', async ({ page }) => {
    await openMission(page, 1180, 820);
    await seed(page);
    await expect(page.getByTestId('component-palette')).toBeVisible();
    await page.getByTestId('sim-start').click();
    await expect(page.getByTestId('component-palette')).toBeHidden();
    await expect(page.getByTestId('canvas-left-grimoire')).toHaveAttribute('aria-pressed', 'false');
  });
});
