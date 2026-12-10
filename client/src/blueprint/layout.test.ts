import { describe, expect, it } from 'vitest';
import { NODE_BOX, ROW_GAP, boxesIntersect, edgeAnchors, findFreePosition, fitAroundPanels, fitTransform, refitScreenBox, traySide, withOverhang, type Box } from './layout';

const box = (x: number, y: number): Box => ({ x, y, w: NODE_BOX.w, h: NODE_BOX.h });

describe('findFreePosition (nodes added by tap/keyboard never stack)', () => {
  it('keeps the desired point when it is free', () => {
    expect(findFreePosition([], { x: 100, y: 100 })).toEqual({ x: 100, y: 100 });
  });

  it('moves away from an occupied spot and the result does not overlap anything', () => {
    const occupied = [box(100, 100)];
    const p = findFreePosition(occupied, { x: 100, y: 100 });
    expect(p).not.toEqual({ x: 100, y: 100 });
    expect(occupied.some((o) => boxesIntersect(box(p.x, p.y), o))).toBe(false);
  });

  it('adding ten nodes at the same point yields ten non-overlapping boxes', () => {
    const placed: Box[] = [];
    for (let i = 0; i < 10; i += 1) {
      const p = findFreePosition(placed, { x: 300, y: 200 });
      placed.push(box(p.x, p.y));
    }
    for (let i = 0; i < placed.length; i += 1) {
      for (let j = i + 1; j < placed.length; j += 1) {
        expect(boxesIntersect(placed[i]!, placed[j]!)).toBe(false);
      }
    }
  });
});

describe('fitTransform ("ajustar à tela")', () => {
  it('centres a small drawing at 100% without upscaling', () => {
    const t = fitTransform([box(0, 0)], { width: 1000, height: 600 });
    expect(t.scale).toBe(1);
    expect(t.panX).toBe(Math.round((1000 - NODE_BOX.w) / 2));
  });

  it('shrinks a wide drawing so every node is inside the viewport', () => {
    const boxes = [box(0, 0), box(2000, 0), box(1000, 800)];
    const view = { width: 1000, height: 600 };
    const t = fitTransform(boxes, view);
    expect(t.scale).toBeLessThan(1);
    for (const b of boxes) {
      const left = b.x * t.scale + t.panX;
      const right = (b.x + b.w) * t.scale + t.panX;
      const top = b.y * t.scale + t.panY;
      const bottom = (b.y + b.h) * t.scale + t.panY;
      expect(left).toBeGreaterThanOrEqual(0);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(view.width);
      expect(bottom).toBeLessThanOrEqual(view.height);
    }
  });

  it('deixa o desenho todo acima de um cartão que cobre o pé do canvas', () => {
    const boxes = [box(0, 0), box(0, 300), box(0, 600), box(0, 900)];
    const view = { width: 390, height: 600 };
    const t = fitTransform(boxes, view, { margin: 12, minScale: 0.3, insets: { bottom: 220 } });
    const lowest = Math.max(...boxes.map((b) => (b.y + b.h) * t.scale + t.panY));
    expect(lowest).toBeLessThanOrEqual(view.height - 220);
    expect(Math.min(...boxes.map((b) => b.y * t.scale + t.panY))).toBeGreaterThanOrEqual(0);
  });

  it('deixa o desenho todo à esquerda de um cartão encostado na direita', () => {
    const boxes = [box(0, 0), box(300, 0), box(600, 0)];
    const view = { width: 680, height: 310 };
    const t = fitTransform(boxes, view, { insets: { right: 300 } });
    expect(Math.max(...boxes.map((b) => (b.x + b.w) * t.scale + t.panX))).toBeLessThanOrEqual(view.width - 300);
    expect(Math.min(...boxes.map((b) => b.x * t.scale + t.panX))).toBeGreaterThanOrEqual(0);
  });

  it('desenho alto demais até no zoom mínimo começa logo abaixo da barra do chefe; sem nada em cima, fica centrado', () => {
    const boxes = Array.from({ length: 6 }, (_, i) => box(0, i * 600));
    const view = { width: 360, height: 500 };
    const t = fitTransform(boxes, view, { margin: 12, minScale: 0.3, insets: { top: 90 } });
    expect(t.scale).toBe(0.3);
    expect(Math.min(...boxes.map((b) => b.y * t.scale + t.panY))).toBe(90 + 12);
    const free = fitTransform(boxes, view, { margin: 12, minScale: 0.3 });
    const top = Math.min(...boxes.map((b) => b.y * free.scale + free.panY));
    const bottom = Math.max(...boxes.map((b) => (b.y + b.h) * free.scale + free.panY));
    expect(Math.round(top + bottom)).toBe(view.height);
  });

  it('conta o selo "recusados/s" que passa da borda do cartão', () => {
    const card = { x: 100, y: 50, w: 184, h: 70 };
    const onScreen = { left: 50, top: 25, right: 142, bottom: 60 };
    const badge = { left: 147, top: 35, right: 247, bottom: 50 };
    const flag = { left: 100, top: 57, right: 150, bottom: 67 };
    const grown = withOverhang(card, onScreen, [badge, flag], 0.5);
    expect(grown).toEqual({ x: 100, y: 50, w: 184 + 210, h: 70 + 14 });
    const view = { width: 390, height: 600 };
    const t = fitTransform([grown], view, { margin: 12 });
    expect((grown.x + grown.w) * t.scale + t.panX).toBeLessThanOrEqual(view.width);
    expect(withOverhang(card, onScreen, [{ left: 0, top: 0, right: 0, bottom: 0 }], 0.5)).toEqual(card);
  });
});

describe('fitAroundPanels (Enquadrar com o Diagnóstico e a linha de status por cima)', () => {
  /* o desenho do CI (android 360×780): 5 peças em 4 fileiras; o canvas tem 521 px de altura */
  const boxes = [box(0, 0), box(0, 300), box(0, 600), box(-100, 900), box(100, 900)];
  const view = { width: 360, height: 521 };
  const opts = { margin: 12, minScale: 0.3 };
  const span = (t: { scale: number; panY: number }) => ({
    top: Math.min(...boxes.map((b) => b.y * t.scale + t.panY)),
    bottom: Math.max(...boxes.map((b) => (b.y + b.h) * t.scale + t.panY)),
  });

  it('painel mais alto (texto quebrou uma linha a mais) continua sem peça embaixo dele', () => {
    for (const panel of [211, 231, 260]) {
      const t = fitAroundPanels(boxes, view, { hard: { bottom: panel + 8 }, all: { bottom: panel + 8 } }, opts);
      expect(span(t).bottom).toBeLessThanOrEqual(view.height - panel - 8);
      expect(span(t).top).toBeGreaterThanOrEqual(0);
    }
  });

  it('a linha de status só guarda o lugar dela se o desenho ainda couber; senão quem manda é o painel', () => {
    const t = fitAroundPanels(boxes, view, { hard: { bottom: 239 }, all: { bottom: 299 } }, opts);
    expect(span(t).bottom).toBeLessThanOrEqual(view.height - 239);
    expect(span(t).top).toBeGreaterThanOrEqual(0);
    expect(t.scale).toBeGreaterThanOrEqual(0.2);
    const roomy = fitAroundPanels([box(0, 0), box(0, 200)], view, { hard: { bottom: 239 }, all: { bottom: 299 } }, opts);
    expect((200 + NODE_BOX.h) * roomy.scale + roomy.panY).toBeLessThanOrEqual(view.height - 299);
  });

  it('sem painel nenhum o zoom mínimo de sempre vale (centrado, como antes)', () => {
    const tall = Array.from({ length: 8 }, (_, i) => box(0, i * 600));
    const t = fitAroundPanels(tall, view, { hard: {}, all: {} }, opts);
    expect(t).toEqual(fitTransform(tall, view, opts));
  });
});

describe('refitScreenBox (marcadores de tamanho fixo na tela)', () => {
  const free = { left: 12, top: 12, right: 378, bottom: 500 };
  it('já dentro: não mexe', () => {
    expect(refitScreenBox({ left: 20, top: 20, right: 300, bottom: 400 }, free, { scale: 0.5, panX: 0, panY: 0 })).toBeNull();
  });
  it('vazando à esquerda mas cabendo: só desloca e centra', () => {
    const next = refitScreenBox({ left: -40, top: 20, right: 300, bottom: 400 }, free, { scale: 0.5, panX: 10, panY: 0 })!;
    expect(next.scale).toBe(0.5);
    const left = -40 + (next.panX - 10);
    expect(left).toBeGreaterThanOrEqual(free.left);
    expect(left + 340).toBeLessThanOrEqual(free.right);
  });
  it('mais largo que a área livre: reduz o zoom e cabe (parte que escala com o zoom)', () => {
    const view = { scale: 0.2, panX: 86, panY: 4 };
    const union = { left: -20, top: 4, right: 411, bottom: 514 };
    const next = refitScreenBox(union, free, view)!;
    expect(next.scale).toBeLessThan(0.2);
    const k = next.scale / view.scale;
    const left = next.panX + (union.left - view.panX) * k;
    const right = next.panX + (union.right - view.panX) * k;
    expect(left).toBeGreaterThanOrEqual(free.left);
    expect(right).toBeLessThanOrEqual(free.right);
  });
  it('mais alto que a área livre: encosta no topo da área livre', () => {
    const next = refitScreenBox({ left: 50, top: -100, right: 100, bottom: 900 }, free, { scale: 1, panX: 0, panY: 0 }, { minScale: 1 })!;
    expect(next.scale).toBe(1);
    expect(-100 + next.panY).toBe(free.top);
  });
});

describe('edgeAnchors (edges never loop behind a card)', () => {
  const a: Box = { x: 400, y: 100, w: 200, h: 120 };
  it('target to the right: right side → left side, classic curve', () => {
    const r = edgeAnchors(a, { x: 700, y: 100, w: 200, h: 120 });
    expect(r.sides).toBeUndefined();
    expect(r.from.x).toBe(600);
    expect(r.to.x).toBe(700);
  });
  it('target below and to the left: leaves from the bottom, enters from the top', () => {
    const r = edgeAnchors(a, { x: 150, y: 320, w: 200, h: 120 });
    expect(r.sides).toEqual({ from: 'bottom', to: 'top' });
    expect(r.from.y).toBe(220);
    expect(r.to.y).toBe(320);
  });
  it('target side by side on the left: left side → right side', () => {
    const r = edgeAnchors(a, { x: 100, y: 110, w: 200, h: 120 });
    expect(r.sides).toEqual({ from: 'left', to: 'right' });
    expect(r.from.x).toBe(400);
    expect(r.to.x).toBe(300);
  });
  it('target above: top → bottom', () => {
    expect(edgeAnchors(a, { x: 380, y: -200, w: 200, h: 120 }).sides).toEqual({ from: 'top', to: 'bottom' });
  });
});

describe('auto-placement rows and the selected card tray (CANVAS-V2 §5)', () => {
  it('a card placed under another keeps at least 64px of vertical gap', () => {
    const occupied = [box(100, 100)];
    const desired = { x: 100, y: 100 + NODE_BOX.h + 10 };
    const p = findFreePosition(occupied, desired);
    expect(p).not.toEqual(desired);
    const overlapsX = p.x < 100 + NODE_BOX.w && p.x + NODE_BOX.w > 100;
    const verticalGap = Math.abs(p.y - 100) - NODE_BOX.h;
    expect(!overlapsX || verticalGap >= ROW_GAP).toBe(true);
  });

  it('the tray goes below when free, above when a neighbour is below, right when both are taken', () => {
    const card = { x: 0, y: 200, w: 200, h: 120 };
    const tray = { w: 0, h: 48, gap: 9 };
    expect(traySide(card, [], tray)).toBe('below');
    const below = { x: 0, y: 340, w: 200, h: 120 };
    expect(traySide(card, [below], tray)).toBe('above');
    const above = { x: 0, y: 40, w: 200, h: 120 };
    expect(traySide(card, [below, above], tray)).toBe('right');
  });

  it('vertical flow: a node below leaves from the bottom and enters on top even when it is also to the right', () => {
    const a = { x: 0, y: 0, w: 160, h: 80 };
    const b = { x: 300, y: 200, w: 160, h: 80 };
    expect(edgeAnchors(a, b).sides).toBeUndefined();
    expect(edgeAnchors(a, b, { vertical: true }).sides).toEqual({ from: 'bottom', to: 'top' });
  });
});
