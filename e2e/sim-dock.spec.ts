import { expect, test, type Page } from '@playwright/test';

type Box = { x: number; y: number; width: number; height: number };

async function openSandbox(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
  await page.goto('/play');
  await page.getByTestId('library-sandbox-cta').click();
  await expect(page.getByTestId('sim-start')).toBeVisible();
}

async function box(page: Page, selector: string): Promise<Box> {
  const b = await page.locator(selector).first().boundingBox();
  expect(b, selector).not.toBeNull();
  return b as Box;
}

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;

test.describe('faixa da simulação', () => {
  for (const [width, height] of [
    [390, 844],
    [768, 1024],
  ]) {
    test(`telefone/tablet ${width}px em pé: Simular e Tráfego numa linha com 44px, desfazer/refazer e Enquadrar embaixo`, async ({ page }) => {
      await openSandbox(page, width, height);
      const dock = await box(page, '.sdq-cv-dock');
      const slider = await box(page, '[data-testid="sim-traffic"]');
      expect(slider.width).toBeGreaterThan(dock.width * 0.25);
      expect(slider.height).toBeGreaterThanOrEqual(44);
      // Leitura/escrita saiu da faixa: fica em Painéis › Carga (CANVAS-V2 §5).
      await expect(page.locator('.sdq-cv-dock [data-testid="sim-read-ratio"]')).toBeHidden();
      const start = await box(page, '[data-testid="sim-start"]');
      expect(Math.abs(start.y + start.height / 2 - (slider.y + slider.height / 2))).toBeLessThan(12);
      for (const id of ['canvas-undo', 'canvas-redo', 'canvas-fit']) {
        const b = await box(page, `.sdq-cv-dock [data-testid="${id}"]`);
        expect(b.width, id).toBeGreaterThanOrEqual(44);
        expect(b.y, id).toBeGreaterThanOrEqual(slider.y + slider.height - 1);
      }
      const overflow = await page.locator('.sdq-cv-dock').evaluate((el) => el.scrollHeight - el.clientHeight);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  for (const [width, height] of [
    [1180, 820],
    [1280, 720],
    [1440, 900],
    [1568, 900],
  ]) {
    test(`desktop ${width}px: HUD no topo sem sobreposição e linha de capacidade inteira`, async ({ page }) => {
      await openSandbox(page, width, height);
      const hud = await box(page, '[data-testid="canvas-hud"]');
      const canvas = await box(page, '[data-testid="blueprint-canvas"]');
      expect(hud.y + hud.height).toBeLessThanOrEqual(canvas.y + 1);
      const ids = ['sim-start', 'sim-rps', 'dock-load', 'sim-clock', 'sim-speed'];
      const boxes: Box[] = [];
      for (const id of ids) {
        const b = await box(page, `[data-testid="${id}"]`);
        expect(b.x, id).toBeGreaterThanOrEqual(hud.x);
        expect(b.x + b.width, id).toBeLessThanOrEqual(hud.x + hud.width + 1);
        boxes.push(b);
      }
      for (let i = 0; i < boxes.length; i += 1) {
        for (let j = i + 1; j < boxes.length; j += 1) expect(overlaps(boxes[i]!, boxes[j]!), `${ids[i]} × ${ids[j]}`).toBe(false);
      }
      const capacity = await box(page, '.sdq-cv-capacity');
      for (const [i, b] of boxes.entries()) expect(overlaps(b, capacity), ids[i]).toBe(false);
      const clipped = await page.locator('.sdq-cv-capacity').evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(clipped).toBeLessThanOrEqual(0);
    });
  }
});
