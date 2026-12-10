import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentConfig } from '../schema/architecture-graph';
import { normalizeGraph } from '../schema/normalize-graph';
import { design, e, n } from '../missions/fichas/kit';
import { evaluateSimulation } from './evaluate-simulation';

const OFFERED = 1_000;

function gatewayGraph(retryMax: number, retryBudgetPct: number, circuitBreaker?: boolean): ArchitectureGraph {
  const gw: ComponentConfig = { kind: 'api_gateway', authRequired: false, timeoutMs: 3000, retryMax, retryBudgetPct, ...(circuitBreaker === undefined ? {} : { circuitBreaker }) };
  const g = design([n('client', 'client_web'), n('gw', 'api_gateway', 1, gw), n('app', 'app_server', 1)], [e('client', 'gw'), e('gw', 'app')]);
  return { ...g, simulation: { running: false, speed: 1, traffic: 1, readRatio: 100, rps: OFFERED, readRps: OFFERED, writeRps: 0 } };
}

const arrivingAtApp = (g: ArchitectureGraph, event: 'instance_slow'): number => {
  const app = evaluateSimulation(g, { eventId: event, targetNodeId: 'app' }).runtime.app!;
  return app.servedRps + app.droppedRps;
};

describe('API Gateway circuit breaker (AD-139)', () => {
  it('with a slow backend, 3 retries multiply the load and the breaker holds it within 10 %', () => {
    const storm = arrivingAtApp(gatewayGraph(3, 300), 'instance_slow');
    const breaker = arrivingAtApp(gatewayGraph(3, 300, true), 'instance_slow');
    expect(storm).toBeGreaterThan(OFFERED * 2);
    expect(breaker).toBeLessThanOrEqual(OFFERED * 1.1 * 1.001);
  });

  it('off, absent and false behave the same: nothing changes for designs saved before the option', () => {
    const absent = evaluateSimulation(gatewayGraph(3, 300), { eventId: 'instance_slow', targetNodeId: 'app' });
    const off = evaluateSimulation(gatewayGraph(3, 300, false), { eventId: 'instance_slow', targetNodeId: 'app' });
    expect(off.runtime.app).toEqual(absent.runtime.app);
    expect(off.availability).toBe(absent.availability);
  });

  it('normalization keeps only an explicit true and does not add the flag to old designs', () => {
    const gwConfig = (g: ArchitectureGraph) => normalizeGraph(g).nodes.find((x) => x.id === 'gw')!.config as unknown as Record<string, unknown>;
    expect('circuitBreaker' in gwConfig(gatewayGraph(3, 300))).toBe(false);
    expect('circuitBreaker' in gwConfig(gatewayGraph(3, 300, false))).toBe(false);
    expect(gwConfig(gatewayGraph(3, 300, true)).circuitBreaker).toBe(true);
    expect(gwConfig(gatewayGraph(3, 300, true)).retryMax).toBe(3);
  });
});
