import { describe, expect, it } from 'vitest';
import { SANDBOX_PROBLEM_ID, type ArchitectureGraph, type SharedDesign } from '@sdq/shared';
import { CARD_ASSETS } from './card-assets';
import { CARD_HEIGHT, CARD_WIDTH, layoutShareCard, shareDescription, type ShareCardLayout } from './card-layout';
import { measureRenderedBox, renderCardPng } from './card-png';
import { renderCardSvg } from './card-svg';
import { fitText, measureText, sanitizeForFont } from './text-measure';

const HOST = 'systems-grimoire.vercel.app';

function chain(n: number, label = (i: number) => `Serviço ${i}`): ArchitectureGraph {
  const nodes = Array.from({ length: n }, (_, i) => ({
    id: `n${i}`,
    type: i === 0 ? ('client_web' as const) : ('app_server' as const),
    label: label(i),
    position: { x: (i % 20) * 260, y: Math.floor(i / 20) * 180 },
  }));
  const edges = nodes.slice(1).map((node, i) => ({ id: `e${i}`, from: nodes[i]!.id, to: node.id, direction: 'forward' as const }));
  return { nodes, edges };
}

const small: SharedDesign = { v: 1, problemId: 'url-shortener', graph: chain(3), title: 'Encurtador com cache na borda' };
const huge: SharedDesign = {
  v: 1,
  problemId: SANDBOX_PROBLEM_ID,
  lang: 'en',
  graph: chain(200, (i) => `WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW ${i} 🚀`),
  title: 'W'.repeat(80),
};

function insideFrame(layout: ShareCardLayout): void {
  for (const n of layout.nodes) {
    expect(n.x).toBeGreaterThanOrEqual(layout.drawing.x - 0.01);
    expect(n.y).toBeGreaterThanOrEqual(layout.drawing.y - 0.01);
    expect(n.x + n.w).toBeLessThanOrEqual(layout.drawing.x + layout.drawing.w + 0.01);
    expect(n.y + n.h).toBeLessThanOrEqual(layout.drawing.y + layout.drawing.h + 0.01);
  }
  for (const t of layout.texts) {
    const left = t.anchor === 'end' ? t.x - t.width : t.x;
    expect(left).toBeGreaterThanOrEqual(40);
    expect(left + t.width).toBeLessThanOrEqual(CARD_WIDTH - 40);
    expect(t.y - t.size).toBeGreaterThanOrEqual(20);
    expect(t.y + t.size * 0.3).toBeLessThanOrEqual(CARD_HEIGHT - 20);
  }
}

describe('prévia do link (layout)', () => {
  it('puts every piece inside the drawing area and every text inside the frame', () => {
    insideFrame(layoutShareCard(small, HOST));
    insideFrame(layoutShareCard(huge, HOST));
    insideFrame(layoutShareCard({ v: 1, problemId: 'url-shortener', graph: { nodes: [], edges: [] } }, HOST));
  });

  it('shows the title, the mission, one line per connection and the simulation numbers', () => {
    const layout = layoutShareCard(small, HOST);
    const texts = layout.texts.map((t) => t.text);
    expect(texts[0]).toBe('Encurtador com cache na borda');
    expect(texts).toContain('Carga');
    expect(texts).toContain('Latência p95');
    expect(texts.some((t) => t.endsWith('req/s'))).toBe(true);
    expect(layout.nodes).toHaveLength(3);
    expect(layout.edges).toHaveLength(2);
    expect(layout.stats.loadRps).toBeGreaterThan(0);
    expect(shareDescription(small)).toContain('3 peças · 2 conexões');
  });

  it('cuts long text with an ellipsis and swaps glyphs the fonts lack', () => {
    expect(sanitizeForFont('ok 🚀 漢', 'body')).toBe('ok ? ?');
    const cut = fitText('W'.repeat(80), 'display', 60, 400);
    expect(cut.endsWith('…')).toBe(true);
    expect(measureText(cut, 'display', 60)).toBeLessThanOrEqual(400);
    expect(layoutShareCard(huge, HOST).texts[0]!.text.endsWith('…')).toBe(true);
  });

  it('is deterministic: same design, same SVG', () => {
    expect(renderCardSvg(layoutShareCard(small, HOST))).toBe(renderCardSvg(layoutShareCard(small, HOST)));
    expect(renderCardSvg(layoutShareCard({ ...small, title: '<script>&' }, HOST))).toContain('&lt;script&gt;&amp;');
  });
});

describe('prévia do link (PNG)', () => {
  it('renders a 1200×630 PNG', async () => {
    const png = await renderCardPng(renderCardSvg(layoutShareCard(small, HOST)), CARD_ASSETS);
    expect(Array.from(png.slice(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    expect(view.getUint32(16)).toBe(CARD_WIDTH);
    expect(view.getUint32(20)).toBe(CARD_HEIGHT);
    expect(png.byteLength).toBeGreaterThan(10_000);
    expect(png.byteLength).toBeLessThan(1_000_000);
  });

  it('draws the text with the embedded fonts and keeps it inside the frame', async () => {
    for (const design of [small, huge]) {
      const box = await measureRenderedBox(renderCardSvg(layoutShareCard(design, HOST), { textOnly: true }), CARD_ASSETS);
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(20);
      expect(box!.y).toBeGreaterThanOrEqual(20);
      expect(box!.x + box!.width).toBeLessThanOrEqual(CARD_WIDTH - 20);
      expect(box!.y + box!.height).toBeLessThanOrEqual(CARD_HEIGHT - 20);
      expect(box!.width).toBeGreaterThan(600);
    }
  });
});
