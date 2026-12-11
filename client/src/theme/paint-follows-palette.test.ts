import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ArchitectureGraph } from '@sdq/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { mountCanvasMinimap } from '../ui/canvas-minimap';
import { renderDiagramSvg } from '../ui/diagram-view';
import { renderMiniMap } from '../ui/mini-map';
import { PALETTES } from './palettes';

const graph: ArchitectureGraph = {
  nodes: [
    { id: 'c', type: 'client_web', label: 'Web', position: { x: 0, y: 0 } },
    { id: 'db', type: 'sql_db', label: 'Postgres', position: { x: 300, y: 0 } },
    { id: 'x', type: 'tipo_que_sumiu' as never, label: 'Velho', position: { x: 600, y: 0 } },
  ],
  edges: [{ id: 'e1', from: 'c', to: 'db', direction: 'forward', label: 'SQL' }],
};

const HEX = /#[0-9a-f]{3,8}\b/i;
const paints = (root: Element): string[] =>
  [...root.querySelectorAll<SVGElement>('rect, line, path, circle')].flatMap((el) => [el.style.fill, el.style.stroke, el.getAttribute('fill') ?? '', el.getAttribute('stroke') ?? '']).filter((v) => v && v !== 'none');

describe('o que é pintado em JS segue a paleta (AD-144)', () => {
  afterEach(() => {
    document.querySelector('style[data-test-palettes]')?.remove();
    delete document.documentElement.dataset.palette;
  });

  it('minimapa do canvas: blocos pela raridade da categoria e moldura da vista em tokens, sem hex', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const map = mountCanvasMinimap(host, { getGraph: () => graph, getView: () => ({ scale: 1, panX: 0, panY: 0, width: 800, height: 600 }), centerOn: () => undefined });
    map.setOpen(true);
    const all = paints(map.root);
    expect(all.length).toBeGreaterThan(0);
    expect(all.filter((v) => HEX.test(v))).toEqual([]);
    expect(all.every((v) => v.startsWith('var(--g-'))).toBe(true);
    map.destroy();
  });

  it('minimapa das sessões: pontos e linhas em tokens, sem hex', () => {
    const all = paints(renderMiniMap(graph));
    expect(all.length).toBeGreaterThan(0);
    expect(all.filter((v) => HEX.test(v))).toEqual([]);
  });

  it('o SVG do Diagrama (que pode ser baixado) leva as cores concretas da paleta ativa', () => {
    const style = document.createElement('style');
    style.dataset.testPalettes = '';
    style.textContent = readFileSync(path.resolve(__dirname, 'palettes.css'), 'utf8');
    document.head.append(style);
    document.documentElement.dataset.palette = 'parchment';
    const svg = renderDiagramSvg(graph);
    const box = svg.querySelector('rect')!;
    expect(box.getAttribute('fill')).toBe(PALETTES.parchment.colors.crypt);
    expect(box.getAttribute('stroke')).toBe(PALETTES.parchment.colors['line-rune']);
    expect(svg.querySelector('text')?.getAttribute('fill')).toBe(PALETTES.parchment.colors.ash);
  });
});
