import { playWaveNow } from './rogue-run.test-helper';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { brokenAnchors, type ArchitectureGraph } from '@sdq/shared';
import { setLocale } from '../i18n/locale';
import { mountBlueprintCanvas } from '../blueprint/blueprint-canvas';
import { createSession, resetSessionStore } from '../session/session-store';
import { initGameState } from '../test-hook';
import { createRogueController, type RogueController } from './rogue-controller';
import { juramentoGuard } from './rogue-guards';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

const without = (g: ArchitectureGraph, id: string): ArchitectureGraph => ({
  ...g,
  nodes: g.nodes.filter((n) => n.id !== id),
  edges: g.edges.filter((e) => e.from !== id && e.to !== id),
});

/** A run past its first Crossroads holding a curse anchored on the start drawing's App Server. */
function runWithCurseOnApp(): { c: RogueController; graph: ArchitectureGraph } {
  for (let seed = 1; seed < 200; seed++) {
    const c = createRogueController({ start: { kind: 'free', seed }, mode: 'rogue', storage: memoryStorage(), trackFn: () => undefined, testHook: false });
    const g = c.workingGraph();
    playWaveNow(c, g);
    playWaveNow(c, g);
    const cards = c.state().offer?.cards ?? [];
    const index = cards.findIndex((card) => brokenAnchors(without(g, 'app'), [{ curseId: card.curseId, tier: card.tier, targetNodeId: null, since: 2 }]).length > 0);
    if (index < 0) continue;
    c.choose(index);
    return { c, graph: g };
  }
  throw new Error('no seed with a compute curse in the first hand');
}

describe('Juramento (T17, RG-05.1–2)', () => {
  beforeEach(() => {
    setLocale('pt-BR');
  });

  it('refuses deleting the last node of an active curse anchor, naming the curse, and reports it', () => {
    const { c, graph } = runWithCurseOnApp();
    const emit = vi.fn();
    const guard = juramentoGuard(c, () => graph, emit);
    const app = graph.nodes.find((n) => n.id === 'app')!;
    const message = guard(app, without(graph, 'app'));
    const curse = c.state().curses[0]!.curseId;
    expect(message).toMatch(/^Juramento: .+ prende App Server\./);
    expect(emit).toHaveBeenCalledWith('rogue_blocked_delete', { curseId: curse });
  });

  it('allows the delete when another node still holds the anchor', () => {
    const { c, graph } = runWithCurseOnApp();
    const twin: ArchitectureGraph = {
      ...graph,
      nodes: [...graph.nodes, { id: 'app2', type: 'app_server', label: 'App Server 2', position: { x: 400, y: 200 } }],
      edges: [...graph.edges, { id: 'e-lb-app2', from: 'lb', to: 'app2', direction: 'forward' }, { id: 'e-app2-sql', from: 'app2', to: 'sql', direction: 'forward' }],
    };
    const emit = vi.fn();
    const guard = juramentoGuard(c, () => twin, emit);
    expect(guard(twin.nodes.find((n) => n.id === 'app')!, without(twin, 'app'))).toBeNull();
    expect(emit).not.toHaveBeenCalled();
  });

  it('allows any delete when no curse is active', () => {
    const c = createRogueController({ start: { kind: 'free', seed: 4 }, mode: 'rogue', storage: memoryStorage(), trackFn: () => undefined, testHook: false });
    const g = c.workingGraph();
    expect(juramentoGuard(c, () => g, vi.fn())(g.nodes[1]!, without(g, g.nodes[1]!.id))).toBeNull();
  });

  it('the canvas keeps the node and shows the refusal on every delete path', () => {
    resetSessionStore();
    initGameState();
    createSession('__sandbox__', 'rogue');
    document.body.innerHTML = '';
    const { c, graph } = runWithCurseOnApp();
    const host = document.createElement('div');
    document.body.append(host);
    const canvas = mountBlueprintCanvas(host);
    canvas.setGraph(graph);
    canvas.setDeleteGuard!(juramentoGuard(c, () => canvas.getGraph(), vi.fn()));
    canvas.deleteNode!('app');
    expect(canvas.getGraph().nodes.some((n) => n.id === 'app')).toBe(true);
    expect(document.querySelector('[data-testid="node-delete-blocked"]')!.textContent).toContain('prende App Server');
    canvas.deleteNode!('client');
    expect(canvas.getGraph().nodes.some((n) => n.id === 'client')).toBe(false);
    canvas.destroy();
  });
});
