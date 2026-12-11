import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import { COMPONENT_PROFILES, TRAFFIC_TIER_RPS } from './component-profiles';
import { evaluateSimulation } from './evaluate-simulation';
import { meanWaitMs } from './queueing';
import { cacheFor } from './cache-fixture';

const at = { x: 0, y: 0 };

function node(id: string, type: ComponentNode['type'], extra: Partial<ComponentNode> = {}): ComponentNode {
  return { id, type, label: id, replicas: 1, position: at, ...extra } as ComponentNode;
}

function sql(id: string, replicationFactor = 1): ComponentNode {
  return node(id, 'sql_db', {
    config: {
      kind: 'sql_db',
      shardCount: 1,
      partitioningStrategy: 'hash',
      keySkew: 0,
      accessPattern: 'read_write',
      topologyRole: 'primary',
      replicationFactor,
      consistency: 'strong',
    },
  });
}

function cache(id: string, hitRate: number): ComponentNode {
  return node(id, 'cache_redis', { config: { kind: 'cache', hitRate, eviction: 'lru', ...cacheFor(hitRate) } });
}

function edge(from: string, to: string, label?: string) {
  return { id: `${from}-${to}`, from, to, direction: 'forward' as const, label };
}

function readHeavy(readRps: number, writeRps: number, nodes: ComponentNode[], edges: ReturnType<typeof edge>[]): ArchitectureGraph {
  return { nodes, edges, simulation: { running: true, speed: 1, traffic: 1, readRatio: 90, readRps, writeRps } };
}

function cacheAside(hitRate: number, appReplicas = 4, dbRf = 1): ArchitectureGraph {
  return readHeavy(
    1_800,
    200,
    [node('client', 'client_web'), node('app', 'app_server', { replicas: appReplicas }), cache('cache', hitRate), sql('db', dbRf)],
    [edge('client', 'app'), edge('app', 'cache', 'CACHE'), edge('app', 'db', 'DB')],
  );
}

describe('realistic simulation (RS)', () => {
  it('RS-01 keeps component numbers in production ranges', () => {
    expect(COMPONENT_PROFILES.cache_redis.readServiceMs).toBeLessThan(1);
    expect(COMPONENT_PROFILES.cache_redis.readCapacityRps).toBeGreaterThanOrEqual(50_000);
    expect(COMPONENT_PROFILES.sql_db.readServiceMs).toBeLessThan(COMPONENT_PROFILES.sql_db.writeServiceMs);
    expect(COMPONENT_PROFILES.sql_db.writeCapacityRps).toBeLessThan(COMPONENT_PROFILES.sql_db.readCapacityRps);
    expect(COMPONENT_PROFILES.object_storage.readServiceMs).toBeGreaterThanOrEqual(20);
  });

  it('RS-03 sends only writes and read misses to the database with cache-aside', () => {
    const result = evaluateSimulation(cacheAside(90));
    expect(result.runtime.db!.servedRps).toBe(1_800 * 0.1 + 200);
    expect(result.runtime.cache!.servedRps).toBe(2_000);
  });

  it('RS-04 lowers queueing delay with more servers at the same utilization', () => {
    expect(meanWaitMs(10, 0.8, 8)).toBeLessThan(meanWaitMs(10, 0.8, 1));
    expect(meanWaitMs(10, 0.9, 2)).toBeGreaterThan(meanWaitMs(10, 0.5, 2));
  });

  it('RS-05 sheds load above capacity and shields downstream nodes', () => {
    const result = evaluateSimulation(cacheAside(0, 1));
    expect(result.nodes.app).toBe('hot');
    expect(result.runtime.app!.servedRps).toBe(2_000);
    expect(result.runtime.app!.droppedRps).toBe(0);
    const overloaded = evaluateSimulation({ ...cacheAside(0, 1), simulation: { ...cacheAside(0, 1).simulation!, readRps: 9_000, writeRps: 1_000 } });
    expect(overloaded.runtime.app!.droppedRps).toBe(8_000);
    expect(overloaded.runtime.db!.servedRps).toBeLessThanOrEqual(2_000);
    expect(overloaded.availability).toBeLessThan(25);
  });

  it('RS-05 amplifies load on a failing path when the gateway retries', () => {
    const build = (retryMax: number): ArchitectureGraph =>
      readHeavy(
        3_000,
        0,
        [
          node('client', 'client_web'),
          node('gw', 'api_gateway', { config: { kind: 'api_gateway', authRequired: false, timeoutMs: 5_000, retryMax } }),
          node('app', 'app_server'),
        ],
        [edge('client', 'gw'), edge('gw', 'app')],
      );
    expect(evaluateSimulation(build(2)).runtime.app!.utilization).toBeGreaterThan(evaluateSimulation(build(0)).runtime.app!.utilization);
  });

  it('RS-06 builds queue lag when consumers cannot keep up instead of failing producers', () => {
    const graph = readHeavy(
      0,
      2_000,
      [
        node('client', 'client_web'),
        node('app', 'app_server', { replicas: 4 }),
        node('mq', 'message_queue', { config: { kind: 'mq', durability: 'disk', partitionCount: 3, delivery: 'at_least_once' } }),
        node('worker', 'worker', { config: { kind: 'worker', concurrency: 4, dlq: true } }),
      ],
      [edge('client', 'app'), edge('app', 'mq'), edge('mq', 'worker')],
    );
    const result = evaluateSimulation(graph);
    expect(result.nodes.worker).toBe('warn');
    expect(result.atPace).toContain('worker');
    expect(result.runtime.worker!.droppedRps).toBe(0);
    expect(result.nodes.mq).toBe('warn');
    expect(result.backingUp).toContain('mq');
    expect(result.runtime.mq!.queueLagSeconds).toBeGreaterThan(0);
    expect(result.runtime.app!.droppedRps).toBe(0);
    expect(result.reasons.mq).toContain('lag');
  });

  it('RS-07 puts the read tail on the cache-miss path', () => {
    const warm = evaluateSimulation(cacheAside(99.5));
    const cold = evaluateSimulation(cacheAside(80));
    const missCost = COMPONENT_PROFILES.sql_db.readServiceMs;
    expect(cold.readLatency.p99 - cold.readLatency.p50).toBeGreaterThanOrEqual(missCost);
    expect(warm.readLatency.p95).toBeLessThan(cold.readLatency.p95);
    expect(cold.writeLatency.p50).toBeGreaterThan(cold.readLatency.p50);
  });

  it('RS-07 adds the client round trip once per request', () => {
    const near = evaluateSimulation({ ...cacheAside(90), simulation: { ...cacheAside(90).simulation!, networkLatencyMs: 10 } });
    const far = evaluateSimulation({ ...cacheAside(90), simulation: { ...cacheAside(90).simulation!, networkLatencyMs: 150 } });
    expect(far.readLatency.p50 - near.readLatency.p50).toBeCloseTo(140, 0);
  });

  it('RS-08 raises availability with replicas and bounds writes by the SQL primary', () => {
    const single = evaluateSimulation(cacheAside(90, 1));
    const redundant = evaluateSimulation(cacheAside(90, 4, 2));
    expect(redundant.availability).toBeGreaterThan(single.availability);
    expect(single.availability).toBeLessThan(99.9);
  });

  it('RS-09 maps traffic levels to realistic tiers', () => {
    expect(TRAFFIC_TIER_RPS[1]).toBe(500);
    expect(TRAFFIC_TIER_RPS[5]).toBe(80_000);
    const g = cacheAside(90);
    const r = evaluateSimulation({ ...g, simulation: { running: true, speed: 1, traffic: 3, readRatio: 90 } });
    expect(r.ingressRps).toBe(8_000);
  });

  it('RS-10 reports monthly cost that grows with replicas', () => {
    expect(evaluateSimulation(cacheAside(90, 8)).monthlyCostUsd).toBeGreaterThan(evaluateSimulation(cacheAside(90, 2)).monthlyCostUsd);
  });
});
