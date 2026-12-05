import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_REPLICAS, normalizeGraph, type ArchitectureGraph, type ComponentConfig } from '@sdq/shared';
import { mountComponentPanel } from './component-panel';
import { mountBlueprintCanvas } from '../blueprint/blueprint-canvas';
import { setLocale } from '../i18n/locale';

const graph: ArchitectureGraph = {
  nodes: [
    { id: 'app', type: 'app_server', label: 'App Server', position: { x: 0, y: 0 }, replicas: 2 },
    { id: 'cache', type: 'cache_redis', label: 'Cache', position: { x: 200, y: 0 } },
  ],
  edges: [{ id: 'e1', from: 'app', to: 'cache', direction: 'forward' }],
};

describe('Inspector controls for the mission fields', () => {
  afterEach(() => {
    document.body.replaceChildren();
    setLocale('pt-BR');
  });

  it('sets exact replicas up to 10.000 and clamps anything above', () => {
    const onReplicas = vi.fn();
    const panel = mountComponentPanel({ getGraph: () => graph, onReplicas, onConfigure: vi.fn(), onDelete: vi.fn() });
    document.body.append(panel.root);
    panel.render('app');
    const input = panel.root.querySelector<HTMLInputElement>('[data-testid="component-replicas"]')!;
    input.value = '2.500';
    input.dispatchEvent(new Event('change'));
    expect(onReplicas).toHaveBeenLastCalledWith('app', 2500);
    input.value = '99999';
    input.dispatchEvent(new Event('change'));
    expect(onReplicas).toHaveBeenLastCalledWith('app', MAX_REPLICAS);
    expect(MAX_REPLICAS).toBe(10_000);
  });

  it('toggles the cache geo index and keeps it through normalization', () => {
    let seen: ComponentConfig | null = null;
    const panel = mountComponentPanel({
      getGraph: () => graph,
      onReplicas: vi.fn(),
      onConfigure: vi.fn(),
      onDelete: vi.fn(),
      onConfigChange: (_id, config) => (seen = config),
    });
    document.body.append(panel.root);
    panel.render('cache');
    const sw = panel.root.querySelector<HTMLButtonElement>('[data-testid="inspector-geo-index"]')!;
    expect(sw.getAttribute('aria-checked')).toBe('false');
    sw.click();
    expect(seen).toMatchObject({ kind: 'cache', geoIndex: true });
    const normalized = normalizeGraph({ ...graph, nodes: graph.nodes.map((n) => (n.id === 'cache' ? { ...n, config: seen! } : n)) });
    expect(normalized.nodes.find((n) => n.id === 'cache')!.config).toMatchObject({ geoIndex: true });
    panel.render('app');
    expect(panel.root.querySelector('[data-testid="inspector-geo-index"]')).toBeNull();
  });

  it('marks a connection as the read path for huge accounts (intent "celebrity") and back, with undo', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const canvas = mountBlueprintCanvas(host);
    canvas.setGraph(graph);
    const path = host.querySelector('g[data-edge-id="e1"] > path')!;
    path.dispatchEvent(Object.assign(new MouseEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 }), { pointerId: 1 }));
    const sw = () => document.querySelector<HTMLButtonElement>('[data-testid="connection-intent-celebrity"]')!;
    expect(sw().getAttribute('aria-checked')).toBe('false');
    sw().click();
    expect(canvas.getGraph().edges[0]!.intent).toBe('celebrity');
    expect(sw().getAttribute('aria-checked')).toBe('true');
    sw().click();
    expect(canvas.getGraph().edges[0]!.intent).toBeUndefined();
    canvas.undo();
    expect(canvas.getGraph().edges[0]!.intent).toBe('celebrity');
    canvas.destroy();
  });
});
