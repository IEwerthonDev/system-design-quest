import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  labelCollides,
  createSvgEdgeLayer,
  curvePath,
  formatEdgeRps,
  edgeLabelCenter,
  pointOnEdgeCurve,
  placePill,
  PILL_MIN_GAP,
  type EdgeEndpoints,
} from './svg-edges';

describe('svg-edges curvePath', () => {
  it('uses Bezier C or Q commands, not a straight-only L segment', () => {
    const d = curvePath({ x: 0, y: 50 }, { x: 200, y: 80 });
    expect(d).toMatch(/[CQ]/);
    expect(d).not.toMatch(/^M [^L]+ L [^C]+$/);
    // A straight-only path would be M … L … with no curve command
    const straightOnly = `M 0 50 L 200 80`;
    expect(straightOnly).not.toMatch(/[CQ]/);
    expect(d).not.toBe(straightOnly);
  });

  it('near-coincident endpoints yield a finite curved path d (no NaN)', () => {
    const cases = [
      { from: { x: 0, y: 0 }, to: { x: 0.1, y: 0 } },
      { from: { x: 40, y: 40 }, to: { x: 40, y: 40 } },
      { from: { x: 10, y: 20 }, to: { x: 10.0001, y: 20.0001 } },
    ];
    for (const { from, to } of cases) {
      const d = curvePath(from, to);
      expect(d).toMatch(/[CQ]/);
      expect(d).not.toMatch(/NaN/i);
      const nums = d.match(/-?\d+(\.\d+)?(e[-+]?\d+)?/gi) ?? [];
      expect(nums.length).toBeGreaterThan(0);
      for (const raw of nums) {
        expect(Number.isFinite(Number(raw))).toBe(true);
      }
    }
  });

  it('renders edge paths with Bezier curves via the SVG layer', () => {
    const world = document.createElement('div');
    document.body.append(world);
    const layer = createSvgEdgeLayer(world);
    layer.sync(
      [{ id: 'e1', from: 'a', to: 'b', direction: 'forward', label: 'REQ' }],
      {
        e1: { from: { x: 10, y: 20 }, to: { x: 210, y: 40 } },
      },
      false,
      1,
    );
    const path = world.querySelector('path');
    expect(path).toBeTruthy();
    const d = path!.getAttribute('d') ?? '';
    expect(d).toMatch(/[CQ]/);
    expect(d).not.toMatch(/^M [\d.]+ [\d.]+ L [\d.]+ [\d.]+$/);
    layer.destroy();
  });

  it('preview connection path also uses a Bezier curve', () => {
    const world = document.createElement('div');
    document.body.append(world);
    const layer = createSvgEdgeLayer(world);
    layer.setPreview({ x: 0, y: 0 }, { x: 100, y: 50 });
    const preview = world.querySelector('[data-testid="edge-preview"]');
    expect(preview).toBeTruthy();
    const d = preview!.getAttribute('d') ?? '';
    expect(d).toMatch(/[CQ]/);
    layer.setPreview(null);
    expect(world.querySelector('[data-testid="edge-preview"]')).toBeNull();
    layer.destroy();
  });

  it('colors preview by pair status and survives sync', () => {
    const world = document.createElement('div');
    document.body.append(world);
    const layer = createSvgEdgeLayer(world);
    layer.setPreview({ x: 0, y: 0 }, { x: 80, y: 40 }, 'warn');
    expect(world.querySelector<SVGElement>('[data-testid="edge-preview"]')?.style.stroke).toBe('var(--g-warn)');
    expect(
      world.querySelector('[data-testid="edge-preview"]')?.getAttribute('data-pair-status'),
    ).toBe('warn');
    layer.sync([], {}, false, 1);
    const preview = world.querySelector('[data-testid="edge-preview"]');
    expect(preview).toBeTruthy();
    expect(preview?.getAttribute('data-pair-status')).toBe('warn');
    layer.setPreview({ x: 0, y: 0 }, { x: 80, y: 40 }, 'invalid');
    expect(world.querySelector<SVGElement>('[data-testid="edge-preview"]')?.style.stroke).toBe('var(--g-hot)');
    layer.destroy();
  });

  it('applies warn pair status stroke on committed edges', () => {
    const world = document.createElement('div');
    document.body.append(world);
    const layer = createSvgEdgeLayer(world);
    layer.sync(
      [{ id: 'e1', from: 'a', to: 'b', direction: 'forward', label: 'DB' }],
      { e1: { from: { x: 0, y: 0 }, to: { x: 100, y: 0 } } },
      false,
      1,
      { e1: 'warn' },
    );
    const g = world.querySelector('g[data-edge-id="e1"]');
    expect(g?.getAttribute('data-pair-status')).toBe('warn');
    expect(g?.querySelector<SVGElement>('path')?.style.stroke).toBe('var(--g-warn)');
    layer.destroy();
  });
});

describe('svg-edges packet animation along Bezier (PP-04 AC3)', () => {
  const from = { x: 0, y: 50 };
  const to = { x: 200, y: 80 };
  /** Phase where cubic ≠ straight chord for horizontal-tangent controls. */
  const phase = 0.25;

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('with prefers-reduced-motion, running edges get no packet and a static dashed stroke', () => {
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    vi.stubGlobal(
      'matchMedia',
      (query: string) => ({ matches: query.includes('reduce'), media: query }) as MediaQueryList,
    );
    const world = document.createElement('div');
    document.body.append(world);
    const layer = createSvgEdgeLayer(world);
    layer.sync(
      [{ id: 'e1', from: 'a', to: 'b', direction: 'forward' }],
      { e1: { from, to } },
      true,
      1,
    );
    expect(world.querySelector('circle')).toBeNull();
    const path = world.querySelector('path');
    expect(path?.getAttribute('stroke-dasharray')).toBe('6 6');
    expect(path?.getAttribute('data-flow')).toBe('static');
    layer.destroy();
  });

  it('pointOnEdgeCurve at mid-phase is not the straight chord lerp', () => {
    const onCurve = pointOnEdgeCurve(from, to, phase);
    const chord = {
      x: from.x + (to.x - from.x) * phase,
      y: from.y + (to.y - from.y) * phase,
    };
    expect(onCurve.x).not.toBeCloseTo(chord.x, 5);
    expect(onCurve.y).not.toBeCloseTo(chord.y, 5);
  });

  it('with sim running, packet cx/cy follow the Bezier, not the chord', () => {
    let rafCb: FrameRequestCallback | null = null;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafCb = cb;
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    vi.stubGlobal('performance', { now: () => 0 });

    const world = document.createElement('div');
    document.body.append(world);
    const layer = createSvgEdgeLayer(world);
    layer.sync(
      [{ id: 'e1', from: 'a', to: 'b', direction: 'forward' }],
      { e1: { from, to } },
      true,
      1,
    );

    expect(rafCb).toBeTypeOf('function');
    // phase = ((now - start) / 1000) * speed * 0.35; start=0, speed=1 → now = phase*1000/0.35
    const nowMs = (phase * 1000) / 0.35;
    rafCb!(nowMs);

    const packet = world.querySelector('circle');
    expect(packet).toBeTruthy();
    const cx = Number(packet!.getAttribute('cx'));
    const cy = Number(packet!.getAttribute('cy'));
    const expected = pointOnEdgeCurve(from, to, phase);
    const chord = {
      x: from.x + (to.x - from.x) * phase,
      y: from.y + (to.y - from.y) * phase,
    };

    expect(cx).toBeCloseTo(expected.x, 5);
    expect(cy).toBeCloseTo(expected.y, 5);
    expect(cx).not.toBeCloseTo(chord.x, 5);
    expect(cy).not.toBeCloseTo(chord.y, 5);

    layer.destroy();
    world.remove();
  });
});

describe('svg-edges pill labels + edge activation (CI-01 / CI-02)', () => {
  const endpoints = {
    e1: { from: { x: 10, y: 20 }, to: { x: 210, y: 40 } },
  };

  function firePointerDown(el: Element): void {
    el.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
  }

  afterEach(() => {
    document.body.replaceChildren();
  });

  it('renders a pill with label text when label is non-empty', () => {
    const world = document.createElement('div');
    document.body.append(world);
    const layer = createSvgEdgeLayer(world);
    layer.sync(
      [{ id: 'e1', from: 'a', to: 'b', direction: 'forward', label: 'DB' }],
      endpoints,
      false,
      1,
    );
    const pill = world.querySelector('[data-testid="edge-label"]');
    expect(pill).toBeTruthy();
    expect(pill!.textContent).toContain('DB');
    layer.destroy();
  });

  it('does not render a pill when label is absent or empty', () => {
    const world = document.createElement('div');
    document.body.append(world);
    const layer = createSvgEdgeLayer(world);
    layer.sync(
      [{ id: 'e1', from: 'a', to: 'b', direction: 'forward' }],
      endpoints,
      false,
      1,
    );
    expect(world.querySelector('[data-testid="edge-label"]')).toBeNull();
    layer.sync(
      [{ id: 'e1', from: 'a', to: 'b', direction: 'forward', label: '' }],
      endpoints,
      false,
      1,
    );
    expect(world.querySelector('[data-testid="edge-label"]')).toBeNull();
    layer.destroy();
  });

  it('updates pill text on re-sync without remounting the host svg', () => {
    const world = document.createElement('div');
    document.body.append(world);
    const layer = createSvgEdgeLayer(world);
    const host = layer.svg;
    layer.sync(
      [{ id: 'e1', from: 'a', to: 'b', direction: 'forward', label: 'REQ' }],
      endpoints,
      false,
      1,
    );
    expect(world.querySelector('[data-testid="edge-label"]')!.textContent).toContain('REQ');
    layer.sync(
      [{ id: 'e1', from: 'a', to: 'b', direction: 'forward', label: 'CACHE' }],
      endpoints,
      false,
      1,
    );
    expect(layer.svg).toBe(host);
    expect(world.contains(host)).toBe(true);
    expect(world.querySelector('[data-testid="edge-label"]')!.textContent).toContain('CACHE');
    layer.destroy();
  });

  it('reflects selected edge styling after setSelected + sync', () => {
    const world = document.createElement('div');
    document.body.append(world);
    const layer = createSvgEdgeLayer(world);
    layer.setSelected('e1');
    layer.sync(
      [{ id: 'e1', from: 'a', to: 'b', direction: 'forward', label: 'REQ' }],
      endpoints,
      false,
      1,
    );
    const path = world.querySelector<SVGElement>('path');
    const pill = world.querySelector('[data-testid="edge-label"]');
    expect(path!.style.stroke).toBe('var(--g-arcane)');
    expect(path!.getAttribute('stroke-width')).toBe('2.5');
    expect(pill!.classList.contains('is-selected') || pill!.getAttribute('data-selected') === 'true').toBe(
      true,
    );
    layer.destroy();
  });

  it('delegates pointerdown on path and pill to onEdgeActivate after innerHTML clear', () => {
    const world = document.createElement('div');
    document.body.append(world);
    const activated: string[] = [];
    const layer = createSvgEdgeLayer(world, {
      onEdgeActivate: (edgeId) => {
        activated.push(edgeId);
      },
    });
    layer.sync(
      [{ id: 'e1', from: 'a', to: 'b', direction: 'forward', label: 'REQ' }],
      endpoints,
      false,
      1,
    );
    const path = world.querySelector('g[data-edge-id="e1"] > path');
    expect(path).toBeTruthy();
    firePointerDown(path!);
    expect(activated).toEqual(['e1']);

    layer.sync(
      [{ id: 'e1', from: 'a', to: 'b', direction: 'forward', label: 'DB' }],
      endpoints,
      false,
      1,
    );
    const pill = world.querySelector('[data-testid="edge-label"]');
    expect(pill).toBeTruthy();
    firePointerDown(pill!);
    expect(activated).toEqual(['e1', 'e1']);
    layer.destroy();
  });
});

describe('edge label placement on curves', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  const curves: Record<string, EdgeEndpoints> = {
    steepDown: { from: { x: 0, y: 0 }, to: { x: 120, y: 320 } },
    steepUp: { from: { x: 0, y: 300 }, to: { x: 90, y: 0 } },
    shallow: { from: { x: 0, y: 0 }, to: { x: 400, y: 60 } },
    straight: { from: { x: 0, y: 50 }, to: { x: 300, y: 50 } },
  };

  const samples = (ep: EdgeEndpoints) =>
    Array.from({ length: 201 }, (_, i) => pointOnEdgeCurve(ep.from, ep.to, i / 200));

  const inside = (p: { x: number; y: number }, box: { x: number; y: number; w: number; h: number }) =>
    p.x > box.x && p.x < box.x + box.w && p.y > box.y && p.y < box.y + box.h;

  for (const [name, ep] of Object.entries(curves)) {
    it(`keeps the label pill and the traffic text off the line (${name})`, () => {
      const world = document.createElement('div');
      document.body.append(world);
      const layer = createSvgEdgeLayer(world);
      layer.sync(
        [{ id: 'e1', from: 'a', to: 'b', direction: 'forward', label: 'CACHE' }],
        { e1: ep },
        false,
        1,
        {},
        { e1: 1000 },
      );

      const rect = world.querySelector('[data-testid="edge-label"] rect')!;
      const pill = {
        x: Number(rect.getAttribute('x')),
        y: Number(rect.getAttribute('y')),
        w: Number(rect.getAttribute('width')),
        h: Number(rect.getAttribute('height')),
      };
      const text = world.querySelector('[data-testid="edge-traffic"]')!;
      const tw = text.textContent!.length * 6.2;
      const traffic = {
        x: Number(text.getAttribute('x')) - tw / 2,
        y: Number(text.getAttribute('y')) - 9.5,
        w: tw,
        h: 12,
      };

      for (const p of samples(ep)) {
        expect(inside(p, pill)).toBe(false);
        expect(inside(p, traffic)).toBe(false);
      }
      layer.destroy();
    });
  }

  it('places the label on the opposite side of the traffic text', () => {
    const ep = curves.steepDown;
    const mid = pointOnEdgeCurve(ep.from, ep.to, 0.5);
    const a = edgeLabelCenter(ep.from, ep.to, 40, 16, 1);
    const b = edgeLabelCenter(ep.from, ep.to, 40, 12, -1);
    const da = { x: a.x - mid.x, y: a.y - mid.y };
    const db = { x: b.x - mid.x, y: b.y - mid.y };
    expect(da.x * db.x + da.y * db.y).toBeLessThan(0);
  });
});

describe('edge labels hide when they collide with a node (DESIGN §B.6)', () => {
  it('labelCollides detects overlap with a node box', () => {
    expect(labelCollides({ x: 10, y: 10, w: 40, h: 16 }, [{ x: 0, y: 0, w: 200, h: 120 }])).toBe(true);
    expect(labelCollides({ x: 300, y: 10, w: 40, h: 16 }, [{ x: 0, y: 0, w: 200, h: 120 }])).toBe(false);
  });

  it('hides the intent pill and RPS text that sit on top of a node, keeps the others', () => {
    const world = document.createElement('div');
    document.body.append(world);
    const layer = createSvgEdgeLayer(world);
    const edges = [
      { id: 'e1', from: 'a', to: 'b', direction: 'forward' as const, label: 'READ' },
      { id: 'e2', from: 'c', to: 'd', direction: 'forward' as const, label: 'WRITE' },
    ];
    const endpoints = {
      e1: { from: { x: 0, y: 0 }, to: { x: 300, y: 0 } },
      e2: { from: { x: 0, y: 600 }, to: { x: 300, y: 600 } },
    };
    layer.sync(edges, endpoints, false, 1, {}, { e1: 500, e2: 500 }, [
      { x: 100, y: -80, w: 120, h: 160 },
    ]);
    const pill1 = world.querySelector('[data-testid="edge-label"][data-edge-id="e1"]');
    const pill2 = world.querySelector('[data-testid="edge-label"][data-edge-id="e2"]');
    expect(pill1?.getAttribute('visibility')).toBe('hidden');
    expect(pill2?.getAttribute('visibility')).toBeNull();
    const rps = [...world.querySelectorAll('[data-testid="edge-traffic"]')];
    expect(rps[0]?.getAttribute('visibility')).toBe('hidden');
    expect(rps[1]?.getAttribute('visibility')).toBeNull();
    layer.destroy();
  });
});


describe('edge pill placement (CANVAS-V2 §5)', () => {
  const size = { w: 40, h: 16 };
  it('no pill when the two cards are closer than the minimum gap', () => {
    expect(placePill({ x: 15, y: 0 }, { x: 0, y: 0 }, { x: PILL_MIN_GAP - 1, y: 0 }, size, [])).toBeNull();
  });
  it('slides along the edge normal past a card before giving up', () => {
    const from = { x: 0, y: 0 };
    const to = { x: 200, y: 0 };
    const card = { x: 80, y: -12, w: 40, h: 14 };
    const spot = placePill({ x: 100, y: 0 }, from, to, size, [card]);
    expect(spot).not.toBeNull();
    expect(spot!.x).toBe(100);
    expect(Math.abs(spot!.y)).toBeGreaterThan(0);
    expect(placePill({ x: 100, y: 0 }, from, to, size, [{ x: 60, y: -60, w: 80, h: 120 }])).toBeNull();
  });
});

describe('edge traffic with millions (MISSOES-V2 §M2)', () => {
  it('6.000.000 on an edge reads "6M/s" in English and "6 mi/s" in Portuguese', () => {
    expect(formatEdgeRps(6_000_000, 'en')).toBe('6M/s');
    expect(formatEdgeRps(6_000_000, 'pt-BR')).toBe('6 mi/s');
    expect(formatEdgeRps(600_000, 'en')).toBe('600k/s');
  });

  it('a warn edge does not rely on colour alone: dotted line and the reason as text (AD-144)', () => {
    const world = document.createElement('div');
    document.body.append(world);
    const layer = createSvgEdgeLayer(world);
    layer.sync(
      [
        { id: 'ok', from: 'a', to: 'b', direction: 'forward' },
        { id: 'w', from: 'a', to: 'c', direction: 'forward' },
      ],
      { ok: { from: { x: 0, y: 0 }, to: { x: 100, y: 0 } }, w: { from: { x: 0, y: 100 }, to: { x: 100, y: 100 } } },
      false,
      1,
      { w: 'warn' },
    );
    const okPath = world.querySelector('g[data-edge-id="ok"] path')!;
    const warn = world.querySelector('g[data-edge-id="w"]')!;
    expect(warn.querySelector('path')!.getAttribute('stroke-dasharray')).toBeTruthy();
    expect(warn.querySelector('path')!.getAttribute('stroke-dasharray')).not.toBe(okPath.getAttribute('stroke-dasharray'));
    expect(warn.querySelector('title')?.textContent?.length).toBeGreaterThan(10);
    expect(world.querySelector('g[data-edge-id="ok"] title')).toBeNull();
    layer.destroy();
  });
});
