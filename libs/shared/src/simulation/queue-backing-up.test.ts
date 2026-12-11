import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { neutralChaosEffects } from '../resilience/chaos-modifiers';
import { analyzeTopology } from './analyze-topology';
import { evaluateSimulation } from './evaluate-simulation';

function node(id: string, type: ComponentType, replicas = 1): ComponentNode {
  return { id, type, label: id, replicas, position: { x: 0, y: 0 } };
}
const edge = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, direction: 'forward' as const });

function outboxToSlowWorker(workers: number): ArchitectureGraph {
  return {
    nodes: [node('mobile', 'client_mobile'), node('app', 'app_server', 3), node('db', 'sql_db'), node('relay', 'outbox_relay', 2), node('kafka', 'kafka'), node('worker', 'worker', workers)],
    edges: [edge('mobile', 'app'), edge('app', 'db'), edge('db', 'relay'), edge('relay', 'kafka'), edge('kafka', 'worker')],
    simulation: { running: true, speed: 1, traffic: 1, rps: 800, readRatio: 30 },
  };
}

const codesOn = (graph: ArchitectureGraph, id: string) => analyzeTopology(graph).filter((f) => f.nodeIds.includes(id)).map((f) => f.code);

describe('fila que acumula porque o consumidor é lento', () => {
  const g = outboxToSlowWorker(3);
  const ev = evaluateSimulation(g);

  it('o worker lento trabalha no limite (100 %), ocupado, sem recusar nada e sem virar gargalo (AD-147)', () => {
    expect(ev.runtime.worker!.utilization).toBe(1);
    expect(ev.runtime.worker!.droppedRps).toBe(0);
    expect(ev.nodes.worker).toBe('warn');
    expect(ev.atPace).toEqual(['worker']);
    expect(codesOn(g, 'worker')).not.toContain('BOTTLENECK');
    expect(codesOn(g, 'worker')).not.toContain('QUEUE_BACKLOG');
  });

  it('o achado de fila acumulando aponta a fila e o worker a escalar', () => {
    const lag = analyzeTopology(g).filter((f) => f.code === 'QUEUE_LAG');
    expect(lag).toHaveLength(1);
    expect(lag[0]!.nodeIds).toEqual(['kafka', 'worker']);
  });

  it('a fila com uso baixo mostra o lag crescendo, sem virar gargalo nem "perto do limite"', () => {
    expect(ev.runtime.kafka!.utilization).toBeLessThan(0.1);
    expect(ev.runtime.kafka!.queueLagSeconds).toBeGreaterThan(0);
    expect(ev.nodes.kafka).not.toBe('hot');
    expect(ev.backingUp).toEqual(['kafka']);
    expect(ev.reasons.kafka).toContain('lag');
    expect(codesOn(g, 'kafka')).not.toContain('BOTTLENECK');
    expect(codesOn(g, 'kafka')).not.toContain('QUEUE_BACKLOG');
  });

  it('com consumidores suficientes não há lag nem fila acumulando', () => {
    const fixed = outboxToSlowWorker(3);
    fixed.nodes = fixed.nodes.map((n) =>
      n.id === 'worker' ? { ...n, replicas: 8 } : n.id === 'kafka' ? { ...n, config: { kind: 'kafka', durability: 'disk', partitionCount: 8, retentionHours: 168, replicationFactor: 3 } } : n,
    );
    const ok = evaluateSimulation(fixed);
    expect(ok.runtime.kafka!.queueLagSeconds).toBe(0);
    expect(ok.backingUp).toEqual([]);
  });

  it('fila acima da própria capacidade continua gargalo', () => {
    const fx = neutralChaosEffects();
    fx.capacityMultiplierByNode.kafka = 0.005;
    const choked = evaluateSimulation(g, fx);
    expect(choked.runtime.kafka!.utilization).toBeGreaterThanOrEqual(1);
    expect(choked.nodes.kafka).toBe('hot');
    expect(choked.backingUp).not.toContain('kafka');
  });
});
