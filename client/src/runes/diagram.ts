import type { DiagramEdge, DiagramSpec } from './types';

const BOX_W = 124;
const BOX_H = 44;
const COL_GAP = 52;
const ROW_GAP = 18;
const PAD = 8;

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const shown = (label: string): string => label.replace(/#\d+$/, '');

/** Splits a label into at most two lines of ~15 characters. */
export function wrapLabel(label: string, max = 15): string[] {
  const text = shown(label);
  if (text.length <= max) return [text];
  const words = text.split(' ');
  let first = '';
  for (const w of words) {
    if (!first) first = w;
    else if (`${first} ${w}`.length <= max) first = `${first} ${w}`;
    else break;
  }
  return [first, text.slice(first.length).trim()].filter(Boolean);
}

function defaultEdges(cols: string[][]): DiagramEdge[] {
  const edges: DiagramEdge[] = [];
  for (let i = 0; i < cols.length - 1; i++) for (const from of cols[i]!) for (const to of cols[i + 1]!) edges.push({ from, to });
  return edges;
}

/** Inline SVG for a sheet: plain boxes and arrows, no images, readable at 320 px wide. */
export function renderDiagram(spec: DiagramSpec, uid: string): string {
  const rows = Math.max(...spec.cols.map((c) => c.length));
  const width = PAD * 2 + spec.cols.length * BOX_W + (spec.cols.length - 1) * COL_GAP;
  const height = PAD * 2 + rows * BOX_H + (rows - 1) * ROW_GAP;
  const pos = new Map<string, { x: number; y: number }>();
  spec.cols.forEach((col, ci) => {
    const colH = col.length * BOX_H + (col.length - 1) * ROW_GAP;
    const top = PAD + (height - PAD * 2 - colH) / 2;
    col.forEach((label, ri) => pos.set(label, { x: PAD + ci * (BOX_W + COL_GAP), y: top + ri * (BOX_H + ROW_GAP) }));
  });
  const marker = `rn-arrow-${uid}`;
  const edges = (spec.edges ?? defaultEdges(spec.cols))
    .map((e) => {
      const a = pos.get(e.from);
      const b = pos.get(e.to);
      if (!a || !b) return '';
      const x1 = a.x + BOX_W;
      const y1 = a.y + BOX_H / 2;
      const x2 = b.x - 4;
      const y2 = b.y + BOX_H / 2;
      const back = x2 < x1;
      const d = back
        ? `M${a.x + BOX_W / 2} ${a.y + BOX_H} C ${a.x + BOX_W / 2} ${a.y + BOX_H + 30}, ${b.x + BOX_W / 2} ${b.y + BOX_H + 30}, ${b.x + BOX_W / 2} ${b.y + BOX_H + 4}`
        : `M${x1} ${y1} C ${x1 + COL_GAP / 2} ${y1}, ${x2 - COL_GAP / 2} ${y2}, ${x2} ${y2}`;
      const label = e.label
        ? `<text class="rn-dg__edge-label" x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 6}" text-anchor="middle">${esc(e.label)}</text>`
        : '';
      return `<path class="rn-dg__edge${e.dashed ? ' rn-dg__edge--dashed' : ''}" d="${d}" marker-end="url(#${marker})"/>${label}`;
    })
    .join('');
  const boxes = [...pos.entries()]
    .map(([label, { x, y }]) => {
      const lines = wrapLabel(label);
      const hi = label === spec.hi;
      const text = lines
        .map((line, i) => `<tspan x="${x + BOX_W / 2}" dy="${i === 0 ? (lines.length === 1 ? 5 : -2) : 16}">${esc(line)}</tspan>`)
        .join('');
      return `<g class="rn-dg__box${hi ? ' rn-dg__box--hi' : ''}"><rect x="${x}" y="${y}" width="${BOX_W}" height="${BOX_H}" rx="3"/><text x="${x + BOX_W / 2}" y="${y + BOX_H / 2}" text-anchor="middle">${text}</text></g>`;
    })
    .join('');
  const extra = (spec.edges ?? []).some((e) => (pos.get(e.to)?.x ?? 0) < (pos.get(e.from)?.x ?? 0)) ? 40 : 0;
  return `<figure class="rn-dg"><svg class="rn-dg__svg" viewBox="0 0 ${width} ${height + extra}" role="img" aria-labelledby="${uid}-cap" preserveAspectRatio="xMidYMid meet"><defs><marker id="${marker}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z"/></marker></defs>${edges}${boxes}</svg><figcaption id="${uid}-cap">${esc(spec.caption)}</figcaption></figure>`;
}
