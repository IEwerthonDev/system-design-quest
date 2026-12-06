import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentConfig } from '../schema/architecture-graph';
import { design, e, n } from '../missions/fichas/kit';
import { neutralChaosEffects } from '../resilience/chaos-modifiers';
import { evaluateSimulation } from './evaluate-simulation';

const APP_CAPACITY = 2_000;

function gatewayGraph(rps: number, retryMax: number, retryBudgetPct: number): ArchitectureGraph {
  const gw: ComponentConfig = { kind: 'api_gateway', authRequired: false, timeoutMs: 3000, retryMax, retryBudgetPct };
  const g = design([n('client', 'client_web'), n('gw', 'api_gateway', 1, gw), n('app', 'app_server', 1)], [e('client', 'gw'), e('gw', 'app')]);
  return { ...g, simulation: { running: false, speed: 1, traffic: 1, readRatio: 100, rps, readRps: rps, writeRps: 0 } };
}

function flaky(errorRate: number) {
  const fx = neutralChaosEffects();
  fx.errorRateByNode.app = errorRate;
  return fx;
}

describe('retries conserve requests: goodput never passes capacity', () => {
  it.each([
    [0, 20],
    [3, 20],
    [3, 1000],
    [10, 1000],
  ])('at 150 %% load with %i retries (budget %i %%) availability stays at capacity ÷ offered', (retries, budget) => {
    const ev = evaluateSimulation(gatewayGraph(APP_CAPACITY * 1.5, retries, budget));
    expect(ev.availability).toBeLessThanOrEqual((100 / 1.5) * 1.001);
    expect(ev.servedRps).toBeLessThanOrEqual(APP_CAPACITY * 1.001);
  });

  it('unbudgeted retries multiply the load on the saturated node (retry storm) without serving one request more', () => {
    const none = evaluateSimulation(gatewayGraph(APP_CAPACITY * 1.5, 0, 1000));
    const storm = evaluateSimulation(gatewayGraph(APP_CAPACITY * 1.5, 3, 1000));
    expect(storm.runtime.app!.utilization).toBeGreaterThan(none.runtime.app!.utilization * 2);
    expect(storm.servedRps).toBeLessThanOrEqual(none.servedRps * 1.001);
  });

  it('the retry budget caps the extra load at its percentage', () => {
    const budgeted = evaluateSimulation(gatewayGraph(APP_CAPACITY * 1.5, 3, 20));
    expect(budgeted.runtime.app!.utilization).toBeLessThanOrEqual(1.5 * 1.2 * 1.01);
  });
});

describe('retries recover transient failures only while there is spare capacity and budget', () => {
  it('with headroom, retries turn a 20 % transient error into fewer failures', () => {
    const without = evaluateSimulation(gatewayGraph(500, 0, 100), flaky(0.2));
    const withRetries = evaluateSimulation(gatewayGraph(500, 2, 100), flaky(0.2));
    expect(withRetries.availability).toBeGreaterThan(without.availability + 15);
  });

  it('successes never pass per-attempt success × (1 + budget)', () => {
    const ev = evaluateSimulation(gatewayGraph(500, 5, 10), flaky(0.5));
    const perAttempt = evaluateSimulation(gatewayGraph(500, 0, 10), flaky(0.5)).availability;
    expect(ev.availability).toBeLessThanOrEqual(perAttempt * 1.1 * 1.001);
    expect(ev.availability).toBeGreaterThan(perAttempt);
  });
});
