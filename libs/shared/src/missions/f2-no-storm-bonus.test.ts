import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import { evaluateMission } from './evaluate-mission';
import { MISSION_FIXTURES, MISSIONS } from './fichas';
import { triggeredPitfalls } from './pitfalls';

const f2 = MISSIONS.find((m) => m.id === 'rate-limiter')!;

function gateways(graph: ArchitectureGraph, patch: Record<string, unknown>): ArchitectureGraph {
  const g = structuredClone(graph);
  g.nodes = g.nodes.map((n) => (n.config?.kind === 'api_gateway' ? { ...n, config: { ...n.config, ...patch } as typeof n.config } : n));
  return g;
}

const noStorm = (graph: ArchitectureGraph) => evaluateMission(f2, graph, 'pt-BR').bonuses.find((b) => b.id === 'no-storm')!.done;

describe('F2: bônus "Sem tempestade de retentativas"', () => {
  const great = MISSION_FIXTURES['rate-limiter/great']!;

  it('vale com o Gateway em até 2 retries', () => {
    expect(noStorm(great)).toBe(true);
  });

  it('não vale com 5 retries e sem Circuit breaker', () => {
    expect(noStorm(gateways(great, { retryMax: 5, retryBudgetPct: 300 }))).toBe(false);
  });

  it('vale com 5 retries quando todo Gateway tem o Circuit breaker ligado', () => {
    expect(noStorm(gateways(great, { retryMax: 5, retryBudgetPct: 300, circuitBreaker: true }))).toBe(true);
  });

  it('o bônus e a armadilha de retentativa usam a mesma regra', () => {
    const trap = f2.pitfalls.find((p) => p.trap && JSON.stringify(p.trap).includes('circuitBreaker'))!;
    for (const g of [great, gateways(great, { retryMax: 5 }), gateways(great, { retryMax: 5, circuitBreaker: true })]) {
      expect(triggeredPitfalls(f2, g).includes(trap)).toBe(!noStorm(g));
    }
  });
});
