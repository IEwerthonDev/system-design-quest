import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentConfig, ComponentNode, ConnectionEdge } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { normalizeGraph } from '../schema/normalize-graph';
import { evaluateSimulation } from '../simulation/evaluate-simulation';
import { checkPredicate } from '../missions/evaluate-mission';
import { resolveChaosEffects } from './chaos-modifiers';
import { getMissionEvent } from './mission-events';

function node(id: string, type: ComponentType, replicas = 1, config?: ComponentConfig): ComponentNode {
  return { id, type, label: id, replicas, position: { x: 0, y: 0 }, ...(config ? { config } : {}) };
}
const edge = (from: string, to: string, extra: Partial<ConnectionEdge> = {}): ConnectionEdge => ({ id: `${from}-${to}`, from, to, direction: 'forward', ...extra });

const sql = (role: 'primary' | 'replica' = 'primary', access: 'read' | 'write' | 'read_write' = 'read_write'): ComponentConfig => ({
  kind: 'sql_db',
  shardCount: 2,
  partitioningStrategy: 'hash',
  keySkew: 0,
  accessPattern: access,
  topologyRole: role,
  replicationFactor: 2,
  consistency: 'strong',
});

describe('campos novos (MISSOES-V2 M-03)', () => {
  it('cache_redis.geoIndex só fica no grafo quando ligado', () => {
    const g = normalizeGraph({
      nodes: [
        node('geo', 'cache_redis', 1, { kind: 'cache', hitRate: 90, eviction: 'lru', maxMemoryGb: 4, geoIndex: true }),
        node('plain', 'cache_redis', 1, { kind: 'cache', hitRate: 90, eviction: 'lru', maxMemoryGb: 4 }),
        node('junk', 'cache_redis', 1, { kind: 'cache', hitRate: 90, eviction: 'lru', maxMemoryGb: 4, geoIndex: 'yes' as unknown as boolean }),
      ],
      edges: [],
    });
    expect(g.nodes[0]!.config).toMatchObject({ geoIndex: true });
    expect(g.nodes[1]!.config).not.toHaveProperty('geoIndex');
    expect(g.nodes[2]!.config).not.toHaveProperty('geoIndex');
    expect(checkPredicate({ totalRps: 100, readRatio: 90 }, g, { kind: 'config', type: 'cache_redis', field: 'geoIndex', cmp: 'eq', value: true }).ok).toBe(true);
  });

  it('rótulo de intenção celebrity na aresta é mantido; valor desconhecido sai', () => {
    const g = normalizeGraph({
      nodes: [node('app', 'app_server'), node('db', 'nosql_db')],
      edges: [edge('app', 'db', { intent: 'celebrity' }), { ...edge('db', 'app'), intent: 'vip' as unknown as 'celebrity' }],
    });
    expect(g.edges[0]!.intent).toBe('celebrity');
    expect(g.edges[1]).not.toHaveProperty('intent');
  });

  it('eventos de missão têm nome e descrição nas duas línguas', () => {
    for (const id of ['celebrity_post', 'bot_swarm', 'primary_failover']) {
      const e = getMissionEvent(id)!;
      expect(e.labelPt.length).toBeGreaterThan(3);
      expect(e.descriptionEn.length).toBeGreaterThan(20);
    }
    expect(getMissionEvent('traffic_surge')).toBeUndefined();
  });
});

function feed(hybrid: boolean): ArchitectureGraph {
  return {
    nodes: [
      node('c', 'client_web'),
      node('app', 'app_server', 20),
      node('cache', 'cache_redis', 4, { kind: 'cache', hitRate: 95, eviction: 'lru', maxMemoryGb: 64 }),
      node('db', 'nosql_db', 1, { kind: 'nosql_db', accessPattern: 'read_write', topologyRole: 'primary', model: 'wide_column', shardCount: 10, consistency: 'one' }),
      node('k', 'kafka', 1, { kind: 'kafka', durability: 'disk', partitionCount: 300, retentionHours: 24, replicationFactor: 3 }),
      node('w', 'worker', 50, { kind: 'worker', concurrency: 64, dlq: true }),
    ],
    edges: [
      edge('c', 'app'),
      edge('app', 'cache'),
      edge('cache', 'db'),
      edge('app', 'db', hybrid ? { intent: 'celebrity' } : {}),
      edge('app', 'k'),
      edge('k', 'w'),
      edge('w', 'cache'),
    ],
    simulation: { running: false, speed: 1, traffic: 1, readRatio: 98, rps: 30_600, fanOut: [{ from: 'kafka', to: 'worker', factor: 100 }] },
  };
}

describe('celebrity_post só mexe no fan-out', () => {
  it('a publicação gigante entope a fila de fan-out e mais nada', () => {
    const calm = evaluateSimulation(feed(false));
    const post = evaluateSimulation(feed(false), { eventId: 'celebrity_post' });
    expect(calm.runtime.k!.queueLagSeconds).toBe(0);
    expect(post.runtime.k!.queueLagSeconds).toBeGreaterThan(5);
    // AD-147: the burst waits in the queue; the workers keep pulling at their own pace
    expect(post.edgeRps['k-w']!).toBeLessThanOrEqual(post.runtime.w!.capacityRps);
    expect(post.runtime.w!.droppedRps).toBe(0);
    expect(post.ingressRps).toBe(calm.ingressRps);
    expect(post.availability).toBe(calm.availability);
    expect(post.runtime.app).toEqual(calm.runtime.app);
    expect(post.readLatency).toEqual(calm.readLatency);
  });

  it('com o caminho de leitura das contas gigantes (híbrido), a publicação não entra no fan-out', () => {
    const calm = evaluateSimulation(feed(true));
    const post = evaluateSimulation(feed(true), { eventId: 'celebrity_post' });
    expect(post.runtime).toEqual(calm.runtime);
  });

  it('a magnitude escala a publicação e o predicado da missão enxerga o atraso', () => {
    const small = evaluateSimulation(feed(false), { eventId: 'celebrity_post', magnitude: 1_000_000 });
    const big = evaluateSimulation(feed(false), { eventId: 'celebrity_post' });
    expect(small.runtime.k!.queueLagSeconds).toBeGreaterThan(0);
    expect(small.runtime.k!.queueLagSeconds).toBeLessThan(big.runtime.k!.queueLagSeconds);
    const lag = { kind: 'underDisaster', event: 'celebrity_post', then: { kind: 'metric', metric: 'queueLagSec', cmp: 'lte', value: 5 } } as const;
    const load = { totalRps: 30_600, readRatio: 98, fanOut: { from: 'kafka', to: 'worker', factor: 100 } } as const;
    expect(checkPredicate(load, feed(false), lag).ok).toBe(false);
    expect(checkPredicate(load, feed(true), lag).ok).toBe(true);
  });
});

function gate(scope: 'user' | 'global'): ArchitectureGraph {
  return {
    nodes: [
      node('c', 'client_web'),
      node('rl', 'rate_limiter', 2, { kind: 'rate_limiter', algorithm: 'token_bucket', limitPerSec: 6000, scope }),
      node('app', 'app_server', 4),
    ],
    edges: [edge('c', 'rl'), edge('rl', 'app')],
    simulation: { running: false, speed: 1, traffic: 1, readRatio: 90, rps: 5000 },
  };
}

describe('enxame de robôs: só o limite por chave separa', () => {
  it('o tráfego quadruplica e o extra é excedente', () => {
    const fx = resolveChaosEffects(gate('user'), { eventId: 'bot_swarm' });
    expect(fx.ingressMultiplier).toBe(4);
    expect(fx.surgeIsExcess).toBe(true);
    expect(fx.capacityMultiplierByNode).toEqual({});
    expect(fx.errorRateByNode).toEqual({});
  });

  it('limite por chave recusa os robôs com 429 e o legítimo nem percebe', () => {
    const calm = evaluateSimulation(gate('user'));
    const swarm = evaluateSimulation(gate('user'), { eventId: 'bot_swarm' });
    expect(swarm.ingressRps).toBe(20_000);
    expect(swarm.excessRejectedRps).toBe(15_000);
    expect(swarm.runtime.app!.servedRps).toBe(calm.runtime.app!.servedRps);
    expect(swarm.availability).toBe(calm.availability);
  });

  it('limite global corta todo mundo por igual; um pico legítimo de 4× derruba o App Server', () => {
    expect(evaluateSimulation(gate('global'), { eventId: 'bot_swarm' }).availability).toBeLessThan(50);
    expect(evaluateSimulation(gate('user'), { eventId: 'traffic_surge', magnitude: 4 }).availability).toBeLessThan(50);
  });
});

function orders(queued: boolean): ArchitectureGraph {
  return {
    nodes: [
      node('c', 'client_web'),
      node('app', 'app_server', 4),
      node('primary', 'sql_db', 1, sql('primary', 'write')),
      node('replica', 'sql_db', 1, sql('replica', 'read')),
      ...(queued ? [node('q', 'message_queue'), node('w', 'worker', 4)] : []),
    ],
    edges: queued
      ? [edge('c', 'app'), edge('app', 'replica'), edge('app', 'q'), edge('q', 'w'), edge('w', 'primary')]
      : [edge('c', 'app'), edge('app', 'replica'), edge('app', 'primary')],
    simulation: { running: false, speed: 1, traffic: 1, readRatio: 80, rps: 1000 },
  };
}

describe('failover do primário: escritas fora, leituras seguem', () => {
  it('mira o primário de escrita e dura 20 s por padrão (10/20/40 por grau)', () => {
    const fx = resolveChaosEffects(orders(false), { eventId: 'primary_failover' });
    expect(fx.targetNodeId).toBe('primary');
    expect(fx.writeErrorRateByNode).toEqual({ primary: 1 });
    expect(fx.outageSeconds).toBe(20);
    expect(resolveChaosEffects(orders(false), { eventId: 'primary_failover', magnitude: 40 }).outageSeconds).toBe(40);
    expect(fx.capacityMultiplierByNode).toEqual({});
  });

  it('sem fila, toda escrita falha e as leituras ficam iguais', () => {
    const calm = evaluateSimulation(orders(false));
    const out = evaluateSimulation(orders(false), { eventId: 'primary_failover' });
    expect(out.availability).toBeCloseTo(calm.availability - 20, 0);
    expect(out.readLatency).toEqual(calm.readLatency);
    expect(out.runtime).toEqual(calm.runtime);
  });

  it('com fila no caminho de escrita o cliente não vê o failover', () => {
    const calm = evaluateSimulation(orders(true));
    const out = evaluateSimulation(orders(true), { eventId: 'primary_failover' });
    expect(out.availability).toBe(calm.availability);
  });
});

describe('eventos do catálogo não mudaram', () => {
  it('traffic_surge continua 5× e não marca excedente', () => {
    const fx = resolveChaosEffects(gate('user'), { eventId: 'traffic_surge' });
    expect(fx.ingressMultiplier).toBe(5);
    expect(fx.surgeIsExcess).toBe(false);
    expect(fx.fanOutBurstMessages).toBe(0);
    expect(fx.writeErrorRateByNode).toEqual({});
  });
});
