import { categoryColor, RARITY_COLORS, SDQ_PAINT } from '../theme/tokens';
import { getComponentMeta, type ArchitectureGraph } from '@sdq/shared';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Small map of a design: one dot per node, one line per edge (aria-hidden) plus a text list. */
export function renderMiniMap(graph: ArchitectureGraph, opts: { width?: number; height?: number; label?: string } = {}): HTMLElement {
  const width = opts.width ?? 220;
  const height = opts.height ?? 140;
  const wrap = document.createElement('figure');
  wrap.className = 'sdq-minimap';
  wrap.style.margin = '0';
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('aria-hidden', 'true');
  svg.style.maxWidth = '100%';
  svg.style.height = 'auto';
  const pad = 12;
  const xs = graph.nodes.map((n) => n.position.x);
  const ys = graph.nodes.map((n) => n.position.y);
  const minX = Math.min(...xs, 0);
  const maxX = Math.max(...xs, 1);
  const minY = Math.min(...ys, 0);
  const maxY = Math.max(...ys, 1);
  const sx = (width - pad * 2) / Math.max(1, maxX - minX);
  const sy = (height - pad * 2) / Math.max(1, maxY - minY);
  const s = Math.min(sx, sy);
  const offX = (width - (maxX - minX) * s) / 2;
  const offY = (height - (maxY - minY) * s) / 2;
  const pos = new Map(graph.nodes.map((n) => [n.id, { x: offX + (n.position.x - minX) * s, y: offY + (n.position.y - minY) * s }]));
  for (const e of graph.edges) {
    const a = pos.get(e.from);
    const b = pos.get(e.to);
    if (!a || !b) continue;
    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('x1', String(a.x));
    line.setAttribute('y1', String(a.y));
    line.setAttribute('x2', String(b.x));
    line.setAttribute('y2', String(b.y));
    line.style.stroke = SDQ_PAINT.lineRune;
    line.setAttribute('stroke-width', '1.2');
    svg.append(line);
  }
  for (const n of graph.nodes) {
    const p = pos.get(n.id)!;
    const dot = document.createElementNS(SVG_NS, 'rect');
    dot.setAttribute('x', String(p.x - 4));
    dot.setAttribute('y', String(p.y - 4));
    dot.setAttribute('width', '8');
    dot.setAttribute('height', '8');
    dot.setAttribute('transform', `rotate(45 ${p.x} ${p.y})`);
    let fill = RARITY_COLORS.normal;
    try {
      fill = categoryColor(getComponentMeta(n.type).category);
    } catch {
      /* unknown type from an old snapshot: neutral dot */
    }
    dot.style.fill = fill;
    svg.append(dot);
  }
  const list = document.createElement('figcaption');
  list.className = 'sr-only';
  list.textContent = `${opts.label ? `${opts.label}: ` : ''}${graph.nodes.map((n) => `${n.label}${(n.replicas ?? 1) > 1 ? ` ×${n.replicas}` : ''}`).join(', ')}`;
  wrap.append(svg, list);
  return wrap;
}
