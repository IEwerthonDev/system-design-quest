import { describe, expect, it } from 'vitest';
import { NODE_BOX, boxesIntersect, findFreePosition, fitTransform, type Box } from './layout';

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
});
