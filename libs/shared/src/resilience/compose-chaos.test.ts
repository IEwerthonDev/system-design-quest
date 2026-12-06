import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import { composeChaosEffects, neutralChaosEffects, resolveChaosEffects, scaleChaosEffects, type ChaosEffects } from './chaos-modifiers';
import type { DisasterId } from './mission-events';

const graph: ArchitectureGraph = {
  nodes: [
    { id: 'client', type: 'client_web', label: 'Client', position: { x: 0, y: 0 } },
    { id: 'lb', type: 'load_balancer', label: 'LB', position: { x: 1, y: 0 } },
    { id: 'app', type: 'app_server', label: 'App', replicas: 3, position: { x: 2, y: 0 } },
    { id: 'db', type: 'sql_db', label: 'SQL', position: { x: 3, y: 0 } },
  ],
  edges: [
    { id: 'e1', from: 'client', to: 'lb', direction: 'forward' },
    { id: 'e2', from: 'lb', to: 'app', direction: 'forward' },
    { id: 'e3', from: 'app', to: 'db', direction: 'forward' },
  ],
  simulation: { running: false, speed: 1, traffic: 1, readRatio: 80 },
};

function fx(over: Partial<ChaosEffects>): ChaosEffects {
  return { ...neutralChaosEffects(), ...over };
}

describe('composeChaosEffects', () => {
  it('returns neutral effects for an empty list and the same effects for one', () => {
    const neutral = composeChaosEffects([]);
    expect(neutral.ingressMultiplier).toBe(1);
    expect(neutral.capacityMultiplierByNode).toEqual({});
    expect(neutral.hitRateOverride).toBeNull();
    const a = fx({ capacityMultiplierByNode: { app: 0.5 } });
    expect(composeChaosEffects([a])).toBe(a);
  });

  it('multiplies capacity, combines failure rates and loss, sums RTT, takes the lowest hit rate and ORs the region', () => {
    const out = composeChaosEffects([
      fx({ capacityMultiplierByNode: { app: 0.5 }, errorRateByNode: { app: 0.2 }, extraRttMs: 80, hopLossRate: 0.1, hitRateOverride: 40 }),
      fx({ capacityMultiplierByNode: { app: 0.5 }, errorRateByNode: { app: 0.2 }, extraRttMs: 200, hopLossRate: 0.1, hitRateOverride: 0, regionOutage: true }),
    ]);
    expect(out.capacityMultiplierByNode.app).toBeCloseTo(0.25, 10);
    expect(out.errorRateByNode.app).toBeCloseTo(0.36, 10);
    expect(out.extraRttMs).toBe(280);
    expect(out.hopLossRate).toBeCloseTo(0.19, 10);
    expect(out.hitRateOverride).toBe(0);
    expect(out.regionOutage).toBe(true);
  });

  it('is commutative on the numeric fields for pairs of catalogue events', () => {
    const ids: DisasterId[] = ['cpu_spike', 'instance_crash', 'storage_iops', 'connection_flap', 'high_latency', 'traffic_surge', 'az_failure'];
    const targets: Record<string, string> = { cpu_spike: 'app', instance_crash: 'app', storage_iops: 'db', connection_flap: 'app' };
    for (const a of ids) {
      for (const b of ids) {
        const fa = resolveChaosEffects(graph, { eventId: a, targetNodeId: targets[a] });
        const fb = resolveChaosEffects(graph, { eventId: b, targetNodeId: targets[b] });
        const ab = composeChaosEffects([fa, fb]);
        const ba = composeChaosEffects([fb, fa]);
        for (const key of ['capacityMultiplierByNode', 'serviceMultiplierByNode', 'errorRateByNode'] as const) {
          for (const id of Object.keys({ ...ab[key], ...ba[key] })) expect(ab[key][id]).toBeCloseTo(ba[key][id]!, 12);
        }
        expect(ab.ingressMultiplier).toBeCloseTo(ba.ingressMultiplier, 12);
        expect(ab.extraRttMs).toBe(ba.extraRttMs);
      }
    }
  });
});

describe('scaleChaosEffects', () => {
  it('is the identity at k = 1', () => {
    const a = fx({ capacityMultiplierByNode: { app: 0.4 }, ingressMultiplier: 2 });
    expect(scaleChaosEffects(a, 1)).toEqual(a);
  });

  it('halves a full outage at k = 0.5 and never goes below zero capacity', () => {
    const a = fx({ capacityMultiplierByNode: { app: 0 }, serviceMultiplierByNode: { app: 3 }, errorRateByNode: { app: 0.8 }, ingressMultiplier: 2, extraRttMs: 200 });
    const half = scaleChaosEffects(a, 0.5);
    expect(half.capacityMultiplierByNode.app).toBe(0.5);
    expect(half.serviceMultiplierByNode.app).toBe(2);
    expect(half.errorRateByNode.app).toBeCloseTo(0.4, 12);
    expect(half.ingressMultiplier).toBe(1.5);
    expect(half.extraRttMs).toBe(100);
    const strong = scaleChaosEffects(a, 1.5);
    expect(strong.capacityMultiplierByNode.app).toBe(0);
    expect(strong.errorRateByNode.app).toBe(1);
  });
});
