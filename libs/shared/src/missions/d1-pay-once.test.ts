import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import { evaluateMission } from './evaluate-mission';
import { MISSION_FIXTURES, MISSIONS } from './fichas';
import { triggeredPitfalls } from './pitfalls';

const d1 = MISSIONS.find((m) => m.id === 'delivery-app')!;
const great = MISSION_FIXTURES['delivery-app/great']!;

/** The great D1 with idempotency switched to `on` in the given nodes, and the gateways' retries optionally replaced. */
function variant(idempotent: Record<string, boolean>, retryMax?: number): ArchitectureGraph {
  const g = structuredClone(great);
  g.nodes = g.nodes.map((n) => {
    const c = n.config;
    if (retryMax !== undefined && c?.kind === 'api_gateway') return { ...n, config: { ...c, retryMax } };
    if (!(n.id in idempotent) || (c?.kind !== 'compute' && c?.kind !== 'worker')) return n;
    return { ...n, config: { ...c, idempotency: idempotent[n.id]! } };
  });
  return g;
}

const step = (g: ArchitectureGraph) => evaluateMission(d1, g, 'pt-BR').steps.find((s) => s.id === 'pay-once')!;
const trap = d1.pitfalls.find((p) => p.text.en.includes('idempotency key'))!;

describe('D1: "Cobrar uma vez só" pede idempotência no caminho do pagamento (AD-142)', () => {
  it('o ótimo cumpre: Worker de pagamento com idempotência', () => {
    expect(step(great).done).toBe(true);
  });

  it('Worker com DLQ e sem idempotência não cumpre: a reentrega do Kafka cobra de novo, com ou sem retry no Gateway', () => {
    expect(great.nodes.filter((n) => n.config?.kind === 'worker').every((n) => n.config?.kind === 'worker' && n.config.dlq)).toBe(true);
    expect(step(variant({ 'pay-worker': false, assign: false })).done).toBe(false);
    expect(step(variant({ 'pay-worker': false, assign: false }, 0)).done).toBe(false);
  });

  it('idempotência só antes da fila (na atribuição) não cobre a reentrega ao Worker', () => {
    expect(step(variant({ 'pay-worker': false, assign: true })).done).toBe(false);
  });

  it('idempotência só no Worker de pagamento basta para a meta, mesmo com o retry duplicando pedidos', () => {
    expect(step(variant({ assign: false })).done).toBe(true);
  });

  it('a armadilha de cobrar sem chave dispara com DLQ e sem idempotência, e não no ótimo', () => {
    expect(trap.trap).toBeDefined();
    expect(triggeredPitfalls(d1, great)).not.toContain(trap);
    expect(triggeredPitfalls(d1, variant({ 'pay-worker': false, assign: false }))).toContain(trap);
  });
});
