import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import { evaluateMission } from './evaluate-mission';
import { MISSION_FIXTURES, MISSIONS } from './fichas';

const d1 = MISSIONS.find((m) => m.id === 'delivery-app')!;

function gateways(graph: ArchitectureGraph, patch: Record<string, unknown>): ArchitectureGraph {
  const g = structuredClone(graph);
  g.nodes = g.nodes.map((n) => (n.config?.kind === 'api_gateway' ? { ...n, config: { ...n.config, ...patch } as typeof n.config } : n));
  return g;
}

const edgeGateway = (graph: ArchitectureGraph) => evaluateMission(d1, graph, 'pt-BR').bonuses.find((b) => b.id === 'edge-gateway')!.done;

describe('D1: bônus "Gateway na borda sem tempestade" segue a regra da F2 (AD-140)', () => {
  const great = MISSION_FIXTURES['delivery-app/great']!;

  it('vale com o Gateway em até 2 retries', () => {
    expect(edgeGateway(great)).toBe(true);
  });

  it('não vale com 5 retries e sem Circuit breaker', () => {
    expect(edgeGateway(gateways(great, { retryMax: 5, retryBudgetPct: 300 }))).toBe(false);
  });

  it('vale com 5 retries quando todo Gateway tem o Circuit breaker ligado', () => {
    expect(edgeGateway(gateways(great, { retryMax: 5, retryBudgetPct: 300, circuitBreaker: true }))).toBe(true);
  });
});
