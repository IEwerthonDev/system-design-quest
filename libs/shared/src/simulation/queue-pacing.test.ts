import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentNode, ComponentConfig } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { neutralChaosEffects } from '../resilience/chaos-modifiers';
import { analyzeTopology } from './analyze-topology';
import { evaluateSimulation } from './evaluate-simulation';

/**
 * AD-147: a queue hands each consumer only what it can take. The consumer works at most at 100 %, busy and
 * refusing nothing; the rest waits in the queue as lag; what sits behind the consumer sees only what it processed.
 */

function node(id: string, type: ComponentType, replicas = 1, config?: ComponentConfig): ComponentNode {
  return { id, type, label: id, replicas, position: { x: 0, y: 0 }, ...(config ? { config } : {}) };
}
const edge = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, direction: 'forward' as const });
const worker = (concurrency: number): ComponentConfig => ({ kind: 'worker', concurrency, dlq: true });

/** 2 000 writes/s go into the queue; each worker replica handles 100 jobs/s (concurrency 4, 40 ms a job). */
function pipeline(queue: ComponentType, workers: number[], extra: Partial<ArchitectureGraph> = {}): ArchitectureGraph {
  const ws = workers.map((r, i) => node(`w${i}`, 'worker', r, worker(4)));
  return {
    nodes: [node('c', 'client_web'), node('app', 'app_server', 4), node('q', queue), ...ws, node('db', 'nosql_db', 1)],
    edges: [edge('c', 'app'), edge('app', 'q'), ...ws.flatMap((w) => [edge('q', w.id), edge(w.id, 'db')])],
    simulation: { running: true, speed: 1, traffic: 1, rps: 2000, readRatio: 0 },
    ...extra,
  };
}

describe('fila entrega no ritmo de quem consome (AD-147)', () => {
  it('consumidor lento fica no limite (100 %), ocupado e sem recusar; o excesso vira lag na fila', () => {
    const ev = evaluateSimulation(pipeline('message_queue', [10]));
    expect(ev.runtime.w0!.utilization).toBe(1);
    expect(ev.runtime.w0!.servedRps).toBe(1000);
    expect(ev.runtime.w0!.droppedRps).toBe(0);
    expect(ev.nodes.w0).toBe('warn');
    expect(ev.atPace).toEqual(['w0']);
    expect(ev.reasons.w0).toContain('ritmo');
    expect(ev.nodes.q).toBe('warn');
    expect(ev.backingUp).toEqual(['q']);
    expect(ev.runtime.q!.queueLagSeconds).toBe(60);
    expect(ev.runtime.q!.droppedRps).toBe(0);
  });

  it('o que está atrás do consumidor só vê o que ele processou', () => {
    const ev = evaluateSimulation(pipeline('message_queue', [10]));
    expect(ev.runtime.db!.servedRps).toBe(1000);
    expect(ev.edgeRps['w0-db']).toBe(1000);
    expect(ev.edgeRps['q-w0']).toBe(1000);
  });

  it('o produtor não sofre: a escrita do cliente termina ao entrar na fila', () => {
    const ev = evaluateSimulation(pipeline('message_queue', [10]));
    expect(ev.availability).toBeGreaterThan(99);
    expect(ev.runtime.app!.droppedRps).toBe(0);
  });

  it('o achado é de fila acumulando (fila + consumidor), não de gargalo', () => {
    const g = pipeline('message_queue', [10]);
    const codes = analyzeTopology(g).map((f) => `${f.code}:${f.nodeIds.join(',')}`);
    expect(codes).toContain('QUEUE_LAG:q,w0');
    expect(codes.some((c) => c.startsWith('BOTTLENECK'))).toBe(false);
    expect(codes.some((c) => c.startsWith('QUEUE_BACKLOG:w0'))).toBe(false);
  });

  it('com consumidores suficientes não há lag, nem consumidor ocupado, nem achado', () => {
    const g = pipeline('message_queue', [25]);
    const ev = evaluateSimulation(g);
    expect(ev.runtime.q!.queueLagSeconds).toBe(0);
    expect(ev.atPace).toBeUndefined();
    expect(analyzeTopology(g).map((f) => f.code)).not.toContain('QUEUE_LAG');
  });

  it('fila de trabalho divide entre consumidores concorrentes: o mais rápido puxa mais, o caído não puxa nada', () => {
    const ev = evaluateSimulation(pipeline('message_queue', [5, 20]));
    expect(ev.edgeRps['q-w0']).toBe(500);
    expect(ev.edgeRps['q-w1']).toBe(1500);
    expect(ev.runtime.q!.queueLagSeconds).toBe(0);
    const fx = neutralChaosEffects();
    fx.capacityMultiplierByNode.w0 = 0;
    const down = evaluateSimulation(pipeline('message_queue', [5, 20]), fx);
    expect(down.edgeRps['q-w0'] ?? 0).toBe(0);
    expect(down.edgeRps['q-w1']).toBe(2000);
    expect(down.runtime.q!.queueLagSeconds).toBe(0);
  });

  it('Pub/Sub entrega uma cópia a cada assinante, cada um no seu ritmo: só o lento acumula', () => {
    const g = pipeline('pub_sub', [10, 40]);
    const ev = evaluateSimulation(g);
    expect(ev.edgeRps['q-w0']).toBe(1000);
    expect(ev.edgeRps['q-w1']).toBe(2000);
    expect(ev.nodes.w0).toBe('warn');
    expect(ev.nodes.w1).toBe('ok');
    expect(ev.runtime.q!.queueLagSeconds).toBeGreaterThan(0);
    expect(analyzeTopology(g).find((f) => f.code === 'QUEUE_LAG')!.nodeIds).toEqual(['q', 'w0']);
  });

  it('Event Log: o grupo trabalha no máximo tão largo quanto as partições; o resto vira lag', () => {
    const topic = (partitions: number): ArchitectureGraph => {
      const g = pipeline('kafka', [12]);
      g.nodes = g.nodes.map((n) => (n.id === 'q' ? { ...n, config: { kind: 'kafka', durability: 'disk', partitionCount: partitions, retentionHours: 168, replicationFactor: 3 } } : n));
      return g;
    };
    const few = evaluateSimulation(topic(6));
    expect(few.edgeRps['q-w0']).toBe(600);
    expect(few.nodes.w0).toBe('warn');
    expect(few.reasonCodes.w0?.code).toBe('consumer-partitions');
    expect(few.runtime.q!.queueLagSeconds).toBeGreaterThan(0);
    const enough = evaluateSimulation(topic(24));
    expect(enough.edgeRps['q-w0']).toBe(1200);
  });

  it('fila limitada (bênção do Ultimato) devolve o excesso como 429 ao produtor, sem lag', () => {
    const fx = neutralChaosEffects();
    fx.boundedQueues = true;
    const ev = evaluateSimulation(pipeline('message_queue', [10]), fx);
    expect(ev.backpressureRejectedRps).toBe(1000);
    expect(ev.runtime.q!.queueLagSeconds).toBe(0);
    expect(ev.runtime.w0!.utilization).toBe(1);
  });

  it('regras v3 do Ultimato mantêm a entrega antiga: tudo vai ao consumidor, que passa de 100 %', () => {
    const g = pipeline('message_queue', [10]);
    const ev = evaluateSimulation({ ...g, simulation: { ...g.simulation!, engineRules: 'v3' } });
    expect(ev.runtime.w0!.utilization).toBe(2);
    expect(ev.nodes.w0).toBe('hot');
    expect(ev.atPace).toBeUndefined();
  });
});

describe('pedido síncrono passando por fila (AD-147)', () => {
  /** The balancer sends reads straight into the queue: whoever reads waits for the queue and the worker. */
  function readsIntoQueue(workers: number): ArchitectureGraph {
    return {
      nodes: [node('c', 'client_web'), node('lb', 'load_balancer'), node('q', 'message_queue'), node('w', 'worker', workers, worker(4)), node('db', 'nosql_db')],
      edges: [edge('c', 'lb'), edge('lb', 'q'), edge('q', 'w'), edge('w', 'db')],
      simulation: { running: true, speed: 1, traffic: 1, rps: 1000, readRatio: 80 },
    };
  }

  it('o achado diz que o cliente espera a fila', () => {
    const findings = analyzeTopology(readsIntoQueue(20)).filter((f) => f.code === 'SYNC_THROUGH_QUEUE');
    expect(findings).toHaveLength(1);
    expect(findings[0]!.nodeIds).toEqual(['q', 'lb']);
  });

  it('a leitura espera o consumidor; com a fila acumulando ela espera o lag e passa do tempo limite do cliente', () => {
    const fast = evaluateSimulation(readsIntoQueue(20));
    expect(fast.readLatency.p50).toBeGreaterThan(40);
    expect(fast.availability).toBeGreaterThan(99);
    const slow = evaluateSimulation(readsIntoQueue(5));
    expect(slow.runtime.q!.queueLagSeconds).toBe(60);
    expect(slow.availability).toBeLessThan(25);
    expect(analyzeTopology(readsIntoQueue(5)).find((f) => f.code === 'SYNC_THROUGH_QUEUE')!.reasonPt).toContain('lag');
  });

  it('escrita que só entra na fila (assíncrona) não gera o achado', () => {
    const g = pipeline('message_queue', [25]);
    expect(analyzeTopology(g).map((f) => f.code)).not.toContain('SYNC_THROUGH_QUEUE');
  });
});
