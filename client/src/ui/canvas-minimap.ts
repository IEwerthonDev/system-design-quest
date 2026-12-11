import { getComponentMeta, type ArchitectureGraph } from '@sdq/shared';
import { LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { t } from '../i18n/t';
import { categoryColor, RARITY_COLORS, SDQ_PAINT } from '../theme/tokens';
import type { CanvasView } from '../blueprint/blueprint-canvas';
import { NODE_BOX } from '../blueprint/layout';

const SVG_NS = 'http://www.w3.org/2000/svg';
const W = 200;
const H = 132;
const PAD = 8;

export interface CanvasMinimapSource {
  getGraph(): ArchitectureGraph;
  getView(): CanvasView;
  centerOn(x: number, y: number): void;
}

export interface CanvasMinimap {
  root: HTMLElement;
  setOpen(open: boolean): void;
  isOpen(): boolean;
  refresh(): void;
  destroy(): void;
}

interface Frame {
  minX: number;
  minY: number;
  s: number;
  offX: number;
  offY: number;
}

/** World box that holds every node and the visible area, mapped into the map's pixels. */
export function minimapFrame(graph: ArchitectureGraph, view: CanvasView): Frame {
  const vx = -view.panX / view.scale;
  const vy = -view.panY / view.scale;
  const vw = view.width / view.scale;
  const vh = view.height / view.scale;
  const xs = [vx, vx + vw, ...graph.nodes.flatMap((n) => [n.position.x, n.position.x + NODE_BOX.w])];
  const ys = [vy, vy + vh, ...graph.nodes.flatMap((n) => [n.position.y, n.position.y + NODE_BOX.h])];
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanX = Math.max(1, Math.max(...xs) - minX);
  const spanY = Math.max(1, Math.max(...ys) - minY);
  const s = Math.min((W - PAD * 2) / spanX, (H - PAD * 2) / spanY);
  return { minX, minY, s, offX: (W - spanX * s) / 2, offY: (H - spanY * s) / 2 };
}

function injectStyles(): void {
  if (document.getElementById('sdq-cv-minimap-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-cv-minimap-styles';
  style.textContent = `
    .sdq-cv-minimap {
      position: absolute;
      right: 12px;
      bottom: 12px;
      z-index: 6;
      width: ${W}px;
      height: ${H}px;
      background: var(--g-crypt);
      border: 1px solid var(--g-line-rune);
      border-radius: var(--g-r-panel);
      box-shadow: var(--g-float);
      cursor: pointer;
      touch-action: none;
    }
    .sdq-cv-minimap[hidden] { display: none; }
    .sdq-cv-minimap svg { display: block; width: 100%; height: 100%; }
    .sdq-cv-minimap:focus-visible { outline: 2px solid transparent; box-shadow: var(--g-focus); }
  `;
  document.head.append(style);
}

/** Minimap (M / Mapa): the only layer over the canvas, and only when asked (CANVAS-V2 §0). */
export function mountCanvasMinimap(host: HTMLElement, source: CanvasMinimapSource): CanvasMinimap {
  injectStyles();
  const root = document.createElement('div');
  root.className = 'sdq-cv-minimap';
  root.setAttribute('data-testid', 'canvas-minimap');
  root.setAttribute('role', 'img');
  root.tabIndex = -1;
  root.hidden = true;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('aria-hidden', 'true');
  root.append(svg);
  host.append(root);

  let frame: Frame | null = null;
  const refresh = (): void => {
    if (root.hidden) return;
    const graph = source.getGraph();
    const view = source.getView();
    frame = minimapFrame(graph, view);
    const f = frame;
    const px = (x: number): number => f.offX + (x - f.minX) * f.s;
    const py = (y: number): number => f.offY + (y - f.minY) * f.s;
    const parts: SVGElement[] = [];
    for (const n of graph.nodes) {
      const r = document.createElementNS(SVG_NS, 'rect');
      r.setAttribute('x', String(px(n.position.x)));
      r.setAttribute('y', String(py(n.position.y)));
      r.setAttribute('width', String(Math.max(3, NODE_BOX.w * f.s)));
      r.setAttribute('height', String(Math.max(3, NODE_BOX.h * f.s)));
      r.setAttribute('rx', '1');
      let fill = RARITY_COLORS.normal;
      try {
        fill = categoryColor(getComponentMeta(n.type).category);
      } catch {
        /* unknown type from an old snapshot: neutral block */
      }
      r.style.fill = fill;
      r.setAttribute('fill-opacity', '0.55');
      parts.push(r);
    }
    const vp = document.createElementNS(SVG_NS, 'rect');
    vp.setAttribute('x', String(px(-view.panX / view.scale)));
    vp.setAttribute('y', String(py(-view.panY / view.scale)));
    vp.setAttribute('width', String((view.width / view.scale) * f.s));
    vp.setAttribute('height', String((view.height / view.scale) * f.s));
    vp.setAttribute('fill', 'none');
    vp.style.stroke = SDQ_PAINT.accentHi;
    vp.setAttribute('stroke-width', '1.5');
    vp.setAttribute('data-testid', 'canvas-minimap-viewport');
    parts.push(vp);
    svg.replaceChildren(...parts);
  };

  const moveTo = (ev: PointerEvent): void => {
    if (!frame) return;
    const rect = root.getBoundingClientRect();
    const mx = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * W;
    const my = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * H;
    source.centerOn(frame.minX + (mx - frame.offX) / frame.s, frame.minY + (my - frame.offY) / frame.s);
  };
  let dragging = false;
  root.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    dragging = true;
    try {
      root.setPointerCapture(ev.pointerId);
    } catch {
      /* jsdom */
    }
    moveTo(ev);
  });
  root.addEventListener('pointermove', (ev) => {
    if (dragging) moveTo(ev);
  });
  const stop = (): void => {
    dragging = false;
  };
  root.addEventListener('pointerup', stop);
  root.addEventListener('pointercancel', stop);
  root.addEventListener('wheel', (ev) => ev.stopPropagation());

  const label = (): void => root.setAttribute('aria-label', t('canvas.minimap'));
  label();
  window.addEventListener(LOCALE_CHANGE_EVENT, label);

  return {
    root,
    setOpen(open) {
      root.hidden = !open;
      refresh();
    },
    isOpen: () => !root.hidden,
    refresh,
    destroy() {
      window.removeEventListener(LOCALE_CHANGE_EVENT, label);
      root.remove();
    },
  };
}
