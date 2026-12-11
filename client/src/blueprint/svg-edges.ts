import { motionChoice } from '../vfx/motion';
import { formatMillions, type ConnectionEdge, type ConnectionPairStatus, type Locale } from '@sdq/shared';
import { getLocale } from '../i18n/locale';
import { t } from '../i18n/t';
import { SDQ_PAINT } from '../theme/tokens';
import { boxesIntersect, type Box } from './layout';

/** A label is hidden when its box overlaps any node card (the node always wins). */
export function labelCollides(label: Box, obstacles: readonly Box[]): boolean {
  return obstacles.some((o) => boxesIntersect(label, o));
}

/** Below this gap between the two cards a pill does not fit; the value goes to the edge tap (CANVAS-V2 §5). */
export const PILL_MIN_GAP = 40;

/**
 * Where an edge pill goes: its centre if free, else slid along the edge normal (±10, ±20 px)
 * before giving up. null when the gap is too short or every spot crosses a card (AABB).
 */
export function placePill(
  center: { x: number; y: number },
  from: { x: number; y: number },
  to: { x: number; y: number },
  size: { w: number; h: number },
  obstacles: readonly Box[],
): { x: number; y: number } | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < PILL_MIN_GAP) return null;
  const nx = -dy / len;
  const ny = dx / len;
  for (const k of [0, 10, -10, 20, -20]) {
    const c = { x: center.x + nx * k, y: center.y + ny * k };
    if (!labelCollides({ x: c.x - size.w / 2, y: c.y - size.h / 2, w: size.w, h: size.h }, obstacles)) return c;
  }
  return null;
}

/** Reduced motion (DESIGN §A.6): no packets; the running edge becomes a static dashed stroke. */
export function prefersReducedMotion(): boolean {
  const choice = motionChoice();
  if (choice !== null) return choice;
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

export type EdgeSide = 'left' | 'right' | 'top' | 'bottom';
export interface EdgeSides {
  from: EdgeSide;
  to: EdgeSide;
}

export interface EdgeEndpoints {
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** Card sides the edge leaves/enters; default right → left. */
  sides?: EdgeSides;
}

const SIDE_VECTOR: Record<EdgeSide, { x: number; y: number }> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};

export interface SvgEdgeLayer {
  svg: SVGSVGElement;
  sync(
    edges: ConnectionEdge[],
    endpoints: Record<string, EdgeEndpoints>,
    running: boolean,
    speed: number,
    pairStatus?: Record<string, ConnectionPairStatus>,
    traffic?: Record<string, number> | null,
    obstacles?: readonly Box[],
  ): void;
  setSelected(edgeId: string | null): void;
  setPreview(
    from: { x: number; y: number } | null,
    to?: { x: number; y: number } | null,
    status?: ConnectionPairStatus,
  ): void;
  destroy(): void;
}

export interface CurveControlPoints {
  p0: { x: number; y: number };
  p1: { x: number; y: number };
  p2: { x: number; y: number };
  p3: { x: number; y: number };
}

/** Control points for the cubic Bezier used by `curvePath` / packet animation (PP-04). */
export function edgeCurveControls(
  from: { x: number; y: number },
  to: { x: number; y: number },
  sides?: EdgeSides,
): CurveControlPoints {
  if (sides) {
    const k = Math.max(36, Math.hypot(to.x - from.x, to.y - from.y) * 0.4);
    const a = SIDE_VECTOR[sides.from];
    const b = SIDE_VECTOR[sides.to];
    return {
      p0: { x: from.x, y: from.y },
      p1: { x: from.x + a.x * k, y: from.y + a.y * k },
      p2: { x: to.x + b.x * k, y: to.y + b.y * k },
      p3: { x: to.x, y: to.y },
    };
  }
  const dx = Math.abs(to.x - from.x) * 0.4;
  return {
    p0: { x: from.x, y: from.y },
    p1: { x: from.x + dx, y: from.y },
    p2: { x: to.x - dx, y: to.y },
    p3: { x: to.x, y: to.y },
  };
}

/** Sample a point on the same cubic Bezier as the edge `d` (PP-04 AC3). */
export function pointOnEdgeCurve(
  from: { x: number; y: number },
  to: { x: number; y: number },
  t: number,
  sides?: EdgeSides,
): { x: number; y: number } {
  const { p0, p1, p2, p3 } = edgeCurveControls(from, to, sides);
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
  };
}

function tangentOnEdgeCurve(
  from: { x: number; y: number },
  to: { x: number; y: number },
  t: number,
  sides?: EdgeSides,
): { x: number; y: number } {
  const { p0, p1, p2, p3 } = edgeCurveControls(from, to, sides);
  const u = 1 - t;
  return {
    x: 3 * u * u * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x),
    y: 3 * u * u * (p1.y - p0.y) + 6 * u * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y),
  };
}

const LABEL_GAP_PX = 4;

/**
 * Centre for a box of `width`×`height` beside the curve midpoint, pushed along the normal of the
 * tangent far enough that the box clears the line. `side` 1 = above/left, -1 = below/right.
 */
export function edgeLabelCenter(
  from: { x: number; y: number },
  to: { x: number; y: number },
  width: number,
  height: number,
  side: 1 | -1 = 1,
  sides?: EdgeSides,
): { x: number; y: number } {
  const mid = pointOnEdgeCurve(from, to, 0.5, sides);
  const tangent = tangentOnEdgeCurve(from, to, 0.5, sides);
  const length = Math.hypot(tangent.x, tangent.y);
  let nx = 0;
  let ny = -1;
  if (length > 1e-6) {
    nx = tangent.y / length;
    ny = -tangent.x / length;
    if (ny > 0 || (ny === 0 && nx > 0)) {
      nx = -nx;
      ny = -ny;
    }
  }
  const clearance = (Math.abs(nx) * width) / 2 + (Math.abs(ny) * height) / 2 + LABEL_GAP_PX;
  return { x: mid.x + side * nx * clearance, y: mid.y + side * ny * clearance };
}

/** Cubic Bezier path between edge anchors (PP-04 — must not be straight-only L). */
export function curvePath(
  from: { x: number; y: number },
  to: { x: number; y: number },
  sides?: EdgeSides,
): string {
  const { p0, p1, p2, p3 } = edgeCurveControls(from, to, sides);
  return `M ${p0.x} ${p0.y} C ${p1.x} ${p1.y}, ${p2.x} ${p2.y}, ${p3.x} ${p3.y}`;
}

/** Traço da ligação em aviso: pontilhado, diferente do tracejado 6 6 do movimento reduzido. */
export const WARN_DASH = '2 4';

export function strokeForPairStatus(
  status: ConnectionPairStatus | undefined,
  selected: boolean,
): string {
  if (selected) {
    return SDQ_PAINT.accent;
  }
  if (status === 'warn') {
    return SDQ_PAINT.warning;
  }
  if (status === 'invalid') {
    return SDQ_PAINT.danger;
  }
  return SDQ_PAINT.edgeStroke;
}

export function formatEdgeRps(rps: number, locale: Locale = getLocale()): string {
  if (rps >= 1_000_000) return `${formatMillions(rps, locale)}/s`;
  if (rps >= 10_000) return `${Math.round(rps / 1000)}k/s`;
  if (rps >= 1000) return `${(rps / 1000).toFixed(1)}k/s`;
  return `${Math.round(rps)}/s`;
}

export interface SvgEdgeLayerOptions {
  onEdgeActivate?: (edgeId: string) => void;
}

export function createSvgEdgeLayer(
  world: HTMLElement,
  options: SvgEdgeLayerOptions = {},
): SvgEdgeLayer {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('sdq-blueprint-edges');
  svg.setAttribute('data-testid', 'blueprint-edges');
  Object.assign(svg.style, {
    position: 'absolute',
    inset: '0',
    width: '100%',
    height: '100%',
    overflow: 'visible',
    pointerEvents: 'none',
    zIndex: '1',
  });
  world.append(svg);

  let selectedId: string | null = null;
  let animFrame = 0;
  const packetEls: SVGCircleElement[] = [];
  let previewEl: SVGPathElement | null = null;
  let lastPreview: {
    from: { x: number; y: number };
    to: { x: number; y: number };
    status: ConnectionPairStatus;
  } | null = null;

  // Delegation survives sync's innerHTML clear (listeners on the SVG root).
  svg.addEventListener('pointerdown', (ev) => {
    if (!options.onEdgeActivate) return;
    const target = ev.target;
    if (!(target instanceof Element)) return;
    const edgeHost = target.closest('[data-edge-id]');
    const edgeId = edgeHost?.getAttribute('data-edge-id');
    if (!edgeId) return;
    ev.stopPropagation();
    options.onEdgeActivate(edgeId);
  });

  const clearPreview = (): void => {
    previewEl?.remove();
    previewEl = null;
  };

  const paintPreview = (): void => {
    clearPreview();
    if (!lastPreview) {
      return;
    }
    previewEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    previewEl.setAttribute('d', curvePath(lastPreview.from, lastPreview.to));
    previewEl.setAttribute('fill', 'none');
    previewEl.style.stroke = strokeForPairStatus(lastPreview.status, false);
    previewEl.setAttribute('stroke-width', '1.5');
    previewEl.setAttribute('stroke-dasharray', '6 4');
    previewEl.setAttribute('data-testid', 'edge-preview');
    previewEl.setAttribute('data-pair-status', lastPreview.status);
    previewEl.style.pointerEvents = 'none';
    svg.append(previewEl);
  };

  const setPreview = (
    from: { x: number; y: number } | null,
    to?: { x: number; y: number } | null,
    status: ConnectionPairStatus = 'ok',
  ): void => {
    if (!from || !to) {
      lastPreview = null;
      clearPreview();
      return;
    }
    lastPreview = { from, to, status };
    paintPreview();
  };

  const sync = (
    edges: ConnectionEdge[],
    endpoints: Record<string, EdgeEndpoints>,
    running: boolean,
    speed: number,
    pairStatus: Record<string, ConnectionPairStatus> = {},
    traffic: Record<string, number> | null = null,
    obstacles: readonly Box[] = [],
  ): void => {
    svg.innerHTML = '';
    packetEls.length = 0;
    previewEl = null;
    const reducedMotion = running && prefersReducedMotion();

    for (const edge of edges) {
      const ep = endpoints[edge.id];
      if (!ep) {
        continue;
      }
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.dataset.edgeId = edge.id;
      const status = pairStatus[edge.id];
      if (status) {
        g.dataset.pairStatus = status;
      }

      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', curvePath(ep.from, ep.to, ep.sides));
      path.setAttribute('fill', 'none');
      const selected = selectedId === edge.id;
      path.style.stroke = strokeForPairStatus(status, selected);
      path.setAttribute('stroke-width', selected ? '2.5' : '1.5');
      path.style.pointerEvents = 'stroke';
      path.style.cursor = 'pointer';
      if (reducedMotion) {
        path.setAttribute('stroke-dasharray', '6 6');
        path.dataset.flow = 'static';
      }
      /* aviso não depende só da cor (AD-144): traço pontilhado e o motivo em texto */
      if (status === 'warn' && !selected) path.setAttribute('stroke-dasharray', WARN_DASH);

      g.append(path);
      if (status === 'warn') {
        const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        title.textContent = t('edge.pair.warn');
        g.append(title);
      }

      if (edge.label) {
        const labelText = edge.label;
        const padX = 6;
        const approxW = Math.max(28, labelText.length * 7 + padX * 2);
        const h = 16;
        const base = edgeLabelCenter(ep.from, ep.to, approxW, h, 1, ep.sides);
        const spot = placePill(base, ep.from, ep.to, { w: approxW, h }, obstacles);
        const { x: midX, y: midY } = spot ?? base;
        const pill = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        pill.setAttribute('data-testid', 'edge-label');
        pill.setAttribute('data-edge-id', edge.id);
        if (!selected && !spot) {
          pill.setAttribute('visibility', 'hidden');
          pill.setAttribute('data-collides', 'true');
        }
        if (selected) {
          pill.classList.add('is-selected');
          pill.setAttribute('data-selected', 'true');
        }
        pill.style.pointerEvents = 'all';
        pill.style.cursor = 'pointer';

        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('x', String(midX - approxW / 2));
        rect.setAttribute('y', String(midY - h / 2));
        rect.setAttribute('width', String(approxW));
        rect.setAttribute('height', String(h));
        rect.setAttribute('rx', '2');
        rect.setAttribute('ry', '2');
        rect.style.fill = selected ? SDQ_PAINT.accent : SDQ_PAINT.bgSurface;
        rect.style.stroke = selected ? SDQ_PAINT.accent : SDQ_PAINT.textSubtle;
        rect.setAttribute('stroke-width', '1');

        const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        text.setAttribute('x', String(midX));
        text.setAttribute('y', String(midY + 3.5));
        text.setAttribute('text-anchor', 'middle');
        text.style.fill = selected ? SDQ_PAINT.bg : SDQ_PAINT.text;
        text.setAttribute('font-size', '10');
        text.setAttribute('font-family', "'JetBrains Mono', ui-monospace, monospace");
        text.style.pointerEvents = 'none';
        text.textContent = labelText;

        pill.append(rect, text);
        g.append(pill);
      }

      const rps = traffic?.[edge.id];
      if (rps != null && rps > 0) {
        const flowText = formatEdgeRps(rps);
        const flowW = flowText.length * 6.2;
        const flowBase = edgeLabelCenter(ep.from, ep.to, flowW, 12, -1, ep.sides);
        const flowSpot = placePill(flowBase, ep.from, ep.to, { w: flowW, h: 12 }, obstacles);
        const flowCenter = flowSpot ?? flowBase;
        const flow = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        flow.setAttribute('data-testid', 'edge-traffic');
        if (!flowSpot) {
          flow.setAttribute('visibility', 'hidden');
          flow.setAttribute('data-collides', 'true');
        }
        flow.setAttribute('x', String(flowCenter.x));
        flow.setAttribute('y', String(flowCenter.y + 3.5));
        flow.setAttribute('text-anchor', 'middle');
        flow.style.fill = SDQ_PAINT.textMuted;
        flow.setAttribute('font-size', '11');
        flow.setAttribute('paint-order', 'stroke');
        flow.style.stroke = SDQ_PAINT.bg;
        flow.setAttribute('stroke-width', '4');
        flow.setAttribute('font-family', "'JetBrains Mono', ui-monospace, monospace");
        flow.style.pointerEvents = 'none';
        flow.textContent = flowText;
        g.append(flow);
      }

      if (running && !reducedMotion) {
        const packet = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        packet.setAttribute('r', '4');
        packet.style.fill = SDQ_PAINT.accent;
        packet.dataset.edgeId = edge.id;
        g.append(packet);
        packetEls.push(packet);
      }

      svg.append(g);
    }

    // Re-apply live linking preview after sync clears SVG children.
    paintPreview();

    cancelAnimationFrame(animFrame);
    if (running && packetEls.length > 0) {
      const start = performance.now();
      const tick = (now: number): void => {
        const t = ((now - start) / 1000) * Math.max(1, speed) * 0.35;
        const phase = t % 1;
        for (const edge of edges) {
          const ep = endpoints[edge.id];
          const packet = packetEls.find((p) => p.dataset.edgeId === edge.id);
          if (!ep || !packet) {
            continue;
          }
          const { x, y } = pointOnEdgeCurve(ep.from, ep.to, phase, ep.sides);
          packet.setAttribute('cx', String(x));
          packet.setAttribute('cy', String(y));
        }
        animFrame = requestAnimationFrame(tick);
      };
      animFrame = requestAnimationFrame(tick);
    }
  };

  return {
    svg,
    sync,
    setSelected(edgeId) {
      selectedId = edgeId;
    },
    setPreview,
    destroy() {
      cancelAnimationFrame(animFrame);
      lastPreview = null;
      clearPreview();
      svg.remove();
    },
  };
}
