import { describe, expect, it, vi } from 'vitest';
import type { ArchitectureGraph } from '@sdq/shared';
import { mountCanvasMinimap, minimapFrame } from './canvas-minimap';
import { layerNodes, mountDiagramView } from './diagram-view';

const graph: ArchitectureGraph = {
  nodes: [
    { id: 'c', type: 'client_web', label: 'Web', position: { x: 0, y: 0 } },
    { id: 'gw', type: 'api_gateway', label: 'Portão', position: { x: 300, y: 0 } },
    { id: 'app', type: 'app_server', label: 'App Server', position: { x: 600, y: 0 } },
    { id: 'db', type: 'sql_db', label: 'Postgres', position: { x: 900, y: 0 } },
  ],
  edges: [
    { id: 'e1', from: 'c', to: 'gw', direction: 'forward' },
    { id: 'e2', from: 'gw', to: 'app', direction: 'forward', label: 'ALLOW' },
    { id: 'e3', from: 'app', to: 'db', direction: 'forward' },
    { id: 'e4', from: 'c', to: 'app', direction: 'forward' },
  ],
};

describe('minimapa (M)', () => {
  it('começa escondido, mostra um bloco por nó e a área visível, e clicar centra a vista ali', () => {
    const view = { scale: 1, panX: 0, panY: 0, width: 800, height: 600 };
    const centerOn = vi.fn();
    const host = document.createElement('div');
    document.body.append(host);
    const map = mountCanvasMinimap(host, { getGraph: () => graph, getView: () => view, centerOn });
    expect(map.isOpen()).toBe(false);
    map.setOpen(true);
    expect(map.root.querySelectorAll('rect').length).toBe(graph.nodes.length + 1);
    Object.defineProperty(map.root, 'getBoundingClientRect', { value: () => ({ left: 0, top: 0, width: 200, height: 132 }) });
    const frame = minimapFrame(graph, view);
    const ev = new Event('pointerdown', { bubbles: true, cancelable: true });
    Object.assign(ev, { clientX: frame.offX + (450 - frame.minX) * frame.s, clientY: frame.offY + (60 - frame.minY) * frame.s, pointerId: 1 });
    map.root.dispatchEvent(ev);
    const [x, y] = centerOn.mock.calls[0]!;
    expect(x).toBeCloseTo(450);
    expect(y).toBeCloseTo(60);
    map.destroy();
  });
});

describe('modo Diagrama', () => {
  it('troca o canvas por código Mermaid só leitura e uma prévia em camadas', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const view = mountDiagramView(host, () => graph);
    expect(view.isOpen()).toBe(false);
    view.setOpen(true);
    const code = host.querySelector('[data-testid="diagram-code"]')!.textContent!;
    expect(code.startsWith('flowchart LR')).toBe(true);
    expect(code).toContain('gw -->|ALLOW| app');
    expect(host.querySelector('[data-testid="diagram-preview"] svg')).toBeTruthy();
    expect(host.querySelector('[data-testid="diagram-copy"]')!.textContent).toBe('Copiar');
    view.destroy();
  });

  it('camadas pelo caminho mais longo a partir da entrada', () => {
    const d = layerNodes(graph);
    expect([d.get('c'), d.get('gw'), d.get('app'), d.get('db')]).toEqual([0, 1, 2, 3]);
  });

  it('desenho vazio explica como voltar pro Desenho', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const view = mountDiagramView(host, () => ({ nodes: [], edges: [] }));
    view.setOpen(true);
    expect(host.textContent).toContain('Desenho (1)');
    view.destroy();
  });
});
