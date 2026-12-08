import { describe, expect, it } from 'vitest';
import { MISSION_FIXTURES } from '@sdq/shared';
import { FLOW_LAYER_GAP, FLOW_SIBLING_GAP, flowLayout } from './flow-layout';

describe('flowLayout', () => {
  it('puts each node one layer after its deepest caller and centres siblings', () => {
    const g = flowLayout(MISSION_FIXTURES['url-shortener/great']!);
    const at = (id: string) => g.nodes.find((n) => n.id === id)!.position;
    expect(at('client').x).toBe(0);
    expect(at('lb').x).toBe(FLOW_LAYER_GAP);
    expect(at('app').x).toBe(2 * FLOW_LAYER_GAP);
    expect(at('cache').x).toBe(3 * FLOW_LAYER_GAP);
    expect(at('db').x).toBe(3 * FLOW_LAYER_GAP);
    expect(Math.abs(at('cache').y - at('db').y)).toBe(FLOW_SIBLING_GAP);
  });

  it('keeps every card apart and survives a cycle', () => {
    const base = MISSION_FIXTURES['url-shortener/bad']!;
    const cyclic = { ...base, edges: [...base.edges, { id: 'back', from: 'db', to: 'client', direction: 'forward' as const }] };
    const g = flowLayout(cyclic);
    const keys = new Set(g.nodes.map((n) => `${n.position.x},${n.position.y}`));
    expect(keys.size).toBe(g.nodes.length);
  });
});
