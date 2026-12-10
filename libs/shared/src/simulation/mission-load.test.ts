import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentConfig, ComponentNode, SimulationSettings } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { normalizeSimulation } from '../schema/normalize-graph';
import { checkPredicate } from '../missions/evaluate-mission';
import { evaluateSimulation } from './evaluate-simulation';

function node(id: string, type: ComponentType, replicas = 1, config?: ComponentConfig): ComponentNode {
  return { id, type, label: id, replicas, position: { x: 0, y: 0 }, ...(config ? { config } : {}) };
}

function fanOutGraph(workers: number, simulation: Partial<SimulationSettings> = {}): ArchitectureGraph {
  return {
    nodes: [
      node('c', 'client_web'),
      node('app', 'app_server', 4),
      node('q', 'message_queue', 1, { kind: 'mq', durability: 'disk', partitionCount: 300, delivery: 'at_least_once' }),
      node('w', 'worker', workers, { kind: 'worker', concurrency: 16, dlq: true }),
    ],
    edges: [
      { id: 'c-app', from: 'c', to: 'app', direction: 'forward' },
      { id: 'app-q', from: 'app', to: 'q', direction: 'forward' },
      { id: 'q-w', from: 'q', to: 'w', direction: 'forward' },
    ],
    simulation: { running: false, speed: 1, traffic: 1, readRatio: 0, rps: 100, ...simulation },
  };
}

function limiterGraph(scope: 'user' | 'global', limitPerSec: number, excessShare: number): ArchitectureGraph {
  return {
    nodes: [
      node('c', 'client_web'),
      node('rl', 'rate_limiter', 2, { kind: 'rate_limiter', algorithm: 'token_bucket', limitPerSec, scope }),
      node('app', 'app_server', 4),
    ],
    edges: [
      { id: 'c-rl', from: 'c', to: 'rl', direction: 'forward' },
      { id: 'rl-app', from: 'rl', to: 'app', direction: 'forward' },
    ],
    simulation: { running: false, speed: 1, traffic: 1, readRatio: 100, rps: 5000, excessShare },
  };
}

describe('fan-out na carga da missão (MISSOES-V2 M-02)', () => {
  it('fator 100 na aresta Fila → Worker multiplica o RPS do Worker', () => {
    const plain = evaluateSimulation(fanOutGraph(200));
    const fanned = evaluateSimulation(fanOutGraph(200, { fanOut: [{ from: 'message_queue', to: 'worker', factor: 100 }] }));
    expect(plain.runtime.w!.servedRps).toBe(100);
    expect(fanned.runtime.w!.servedRps).toBe(10_000);
    expect(fanned.edgeRps['q-w']).toBe(10_000);
    expect(fanned.edgeRps['app-q']).toBe(100);
  });

  it('o fator só vale na aresta dos tipos pedidos', () => {
    const other = evaluateSimulation(fanOutGraph(200, { fanOut: [{ from: 'kafka', to: 'worker', factor: 100 }] }));
    expect(other.runtime.w!.servedRps).toBe(100);
  });

  it('Workers que não dão conta do fan-out fazem a fila atrasar, contada em mensagens da fila', () => {
    const rule = { fanOut: [{ from: 'message_queue' as const, to: 'worker' as const, factor: 100 }] };
    const enough = evaluateSimulation(fanOutGraph(40, rule));
    const short = evaluateSimulation(fanOutGraph(10, rule));
    expect(enough.runtime.q!.queueLagSeconds).toBe(0);
    expect(short.runtime.q!.queueLagSeconds).toBeGreaterThan(0);
    expect(short.backingUp).toContain('q');
  });

  it('normaliza as regras de fan-out e descarta as inválidas', () => {
    const sim = normalizeSimulation({
      running: false,
      speed: 1,
      traffic: 1,
      readRatio: 50,
      fanOut: [
        { from: 'message_queue', to: 'worker', factor: 100 },
        { from: 'nope' as ComponentType, to: 'worker', factor: 2 },
        { from: 'kafka', to: 'worker', factor: -1 },
      ],
    });
    expect(sim.fanOut).toEqual([{ from: 'message_queue', to: 'worker', factor: 100 }]);
  });

  it('a carga da missão leva o fan-out para os predicados', () => {
    const g = fanOutGraph(10);
    const util = { kind: 'metric', metric: 'utilization', on: 'worker', cmp: 'lt', value: 1 } as const;
    expect(checkPredicate({ totalRps: 100, readRatio: 0 }, g, util).ok).toBe(true);
    expect(checkPredicate({ totalRps: 100, readRatio: 0, fanOut: { from: 'message_queue', to: 'worker', factor: 100 } }, g, util).ok).toBe(false);
  });
});

describe('tráfego legítimo × excedente (BALANCEAMENTO §10 item 10)', () => {
  it('excedente descartado com 429 por chave não baixa a disponibilidade', () => {
    const clean = evaluateSimulation(limiterGraph('user', 100, 0));
    const withBots = evaluateSimulation(limiterGraph('user', 100, 0.2));
    expect(withBots.runtime.rl!.droppedRps).toBe(1000);
    expect(withBots.runtime.app!.servedRps).toBe(4000);
    expect(withBots.availability).toBe(clean.availability);
  });

  it('limite global corta legítimo e excedente por igual, e o legítimo cortado conta', () => {
    const global = evaluateSimulation(limiterGraph('global', 4000, 0.2));
    const perKey = evaluateSimulation(limiterGraph('user', 4000, 0.2));
    expect(global.runtime.rl!.droppedRps).toBe(1000);
    expect(global.availability).toBeLessThan(perKey.availability - 10);
  });

  it('sem limitador, o excedente chega ao App Server e o que cai do legítimo conta', () => {
    const g: ArchitectureGraph = {
      nodes: [node('c', 'client_web'), node('app', 'app_server', 2)],
      edges: [{ id: 'c-app', from: 'c', to: 'app', direction: 'forward' }],
      simulation: { running: false, speed: 1, traffic: 1, readRatio: 100, rps: 5000, excessShare: 0.2 },
    };
    const ev = evaluateSimulation(g);
    expect(ev.runtime.app!.utilization).toBeGreaterThan(1);
    expect(ev.availability).toBeLessThan(90);
  });
});
