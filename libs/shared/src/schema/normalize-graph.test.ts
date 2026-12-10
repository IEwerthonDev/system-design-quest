import { describe, expect, it } from 'vitest';
import type { CacheConfig } from './architecture-graph';
import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import {
  DEFAULT_SIMULATION,
  defaultConfigForType,
  hasAbsoluteWorkload,
  normalizeGraph,
  normalizeNode,
  normalizeSimulation,
  resolveIngressRps,
} from './normalize-graph';

describe('normalizeGraph', () => {
  it('fills replicas=1 and default simulation for legacy nodes', () => {
    const legacy = {
      nodes: [
        {
          id: 'n1',
          type: 'app_server',
          label: 'App',
          note: 'old note',
          position: { x: 1, y: 2, z: 3 },
        } as ComponentNode,
      ],
      edges: [],
    } as ArchitectureGraph;

    delete (legacy.nodes[0] as { replicas?: number }).replicas;

    const normalized = normalizeGraph(legacy);
    expect(normalized.nodes[0]?.replicas).toBe(1);
    expect(normalized.nodes[0]?.implementationNotes).toBe('old note');
    expect(normalized.simulation).toEqual(DEFAULT_SIMULATION);
    expect(normalized.nodes[0]?.position).toEqual({ x: 1, y: 2, z: 3 });
    expect(normalized.nodes[0]?.config?.kind).toBe('compute');
  });

  it('clamps replicas and applies typed config defaults', () => {
    const node = normalizeNode({
      id: 'c1',
      type: 'cache_redis',
      label: 'Cache',
      replicas: 0,
      position: { x: 0, y: 0 },
    });
    expect(node.replicas).toBe(1);
    expect(node.config).toEqual({
      kind: 'cache',
      hitRate: 81.8,
      eviction: 'lru',
      maxMemoryGb: 4,
      ttlSeconds: 3600,
    });
    expect(defaultConfigForType('cdn')).toEqual({
      kind: 'cdn',
      hitRate: 98.2,
      ttlSeconds: 3600,
      edgeRegions: 8,
    });
    expect(defaultConfigForType('sql_db')?.kind).toBe('sql_db');
    expect(defaultConfigForType('message_queue')).toEqual({
      kind: 'mq',
      durability: 'disk',
      partitionCount: 3,
      delivery: 'at_least_once',
    });
    expect(defaultConfigForType('kafka')?.kind).toBe('kafka');
    expect(defaultConfigForType('pub_sub')?.kind).toBe('mq');
    expect(defaultConfigForType('websocket_gateway')).toEqual({
      kind: 'ws',
      fanOutLimit: 10_000,
      stickySessions: true,
    });
    expect(defaultConfigForType('load_balancer')).toEqual({
      kind: 'lb',
      algorithm: 'round_robin',
      healthCheck: true,
    });
    expect(defaultConfigForType('rate_limiter')?.kind).toBe('rate_limiter');
    expect(defaultConfigForType('object_storage')?.kind).toBe('object_storage');
  });

  it('Outbox Relay: lê o log por padrão, intervalo de polling de 500 ms, preso entre 50 ms e 60 s', () => {
    expect(defaultConfigForType('outbox_relay')).toEqual({ kind: 'outbox', mode: 'log_tailing', pollIntervalMs: 500 });
    const relay = (config?: unknown): ComponentNode =>
      ({ id: 'r', type: 'outbox_relay', label: 'r', position: { x: 0, y: 0 }, ...(config ? { config } : {}) }) as ComponentNode;
    expect(normalizeNode(relay()).config).toEqual({ kind: 'outbox', mode: 'log_tailing', pollIntervalMs: 500 });
    expect(normalizeNode(relay({ kind: 'outbox', mode: 'polling', pollIntervalMs: 10 })).config).toEqual({ kind: 'outbox', mode: 'polling', pollIntervalMs: 50 });
    expect(normalizeNode(relay({ kind: 'outbox', mode: 'polling', pollIntervalMs: 999_999 })).config).toEqual({ kind: 'outbox', mode: 'polling', pollIntervalMs: 60_000 });
    expect(normalizeNode(relay({ kind: 'outbox', mode: 'turbo', pollIntervalMs: 'x' })).config).toEqual({ kind: 'outbox', mode: 'log_tailing', pollIntervalMs: 500 });
    const once = normalizeNode(relay({ kind: 'outbox', mode: 'polling', pollIntervalMs: 1234.6 }));
    expect(normalizeNode(once)).toEqual(once);
  });

  it('migrates legacy kafka mq config to kafka kind', () => {
    const node = normalizeNode({
      id: 'k',
      type: 'kafka',
      label: 'Kafka',
      position: { x: 0, y: 0 },
      config: { kind: 'mq', durability: 'disk', partitionCount: 12, delivery: 'at_least_once' },
    });
    expect(node.config).toMatchObject({
      kind: 'kafka',
      partitionCount: 12,
      replicationFactor: 3,
      retentionHours: 168,
    });
  });

  it('clamps simulation speed and traffic to 1–5', () => {
    const high = normalizeGraph({
      nodes: [],
      edges: [],
      simulation: { running: true, speed: 10, traffic: 9, readRatio: 50 },
    });
    expect(high.simulation?.speed).toBe(5);
    expect(high.simulation?.traffic).toBe(5);

    const low = normalizeGraph({
      nodes: [],
      edges: [],
      simulation: { running: false, speed: 0, traffic: -3, readRatio: 50 },
    });
    expect(low.simulation?.speed).toBe(1);
    expect(low.simulation?.traffic).toBe(1);
  });

  it('a hit rate in the input is ignored: it always comes from memory and TTL', () => {
    const cache = (hitRate: number) =>
      normalizeNode({
        id: 'c',
        type: 'cache_redis',
        label: 'Cache',
        replicas: 2,
        position: { x: 0, y: 0 },
        config: { kind: 'cache', hitRate, eviction: 'lru', maxMemoryGb: 4, ttlSeconds: 300 },
      }).config as CacheConfig;
    expect(cache(150)).toEqual(cache(5));
    expect(cache(150).maxMemoryGb).toBe(4);
    expect(cache(150).ttlSeconds).toBe(300);
  });

  it('normalizing twice changes nothing', () => {
    const once = normalizeGraph({
      nodes: [{ id: 'c', type: 'cache_redis', label: 'Cache', position: { x: 0, y: 0 }, config: { kind: 'cache', hitRate: 95, eviction: 'lru', maxMemoryGb: 4 } }],
      edges: [],
    });
    expect(normalizeGraph(once)).toEqual(once);
  });

  it('clamps scale-critical cdn/mq/ws/lb configs (JR-22)', () => {
    const cdn = normalizeNode({
      id: 'cdn',
      type: 'cdn',
      label: 'CDN',
      replicas: 1,
      position: { x: 0, y: 0 },
      config: {
        kind: 'cdn',
        hitRate: -10,
        ttlSeconds: 999_999,
        edgeRegions: 8,
      },
    });
    expect(cdn.config).toEqual({
      kind: 'cdn',
      hitRate: 99,
      ttlSeconds: 86_400,
      edgeRegions: 8,
    });

    const mq = normalizeNode({
      id: 'mq',
      type: 'message_queue',
      label: 'MQ',
      replicas: 1,
      position: { x: 0, y: 0 },
      config: {
        kind: 'mq',
        durability: 'memory',
        partitionCount: 0,
        delivery: 'at_least_once',
      },
    });
    expect(mq.config).toEqual({
      kind: 'mq',
      durability: 'memory',
      partitionCount: 1,
      delivery: 'at_least_once',
    });

    const ws = normalizeNode({
      id: 'ws',
      type: 'websocket_gateway',
      label: 'WS',
      replicas: 1,
      position: { x: 0, y: 0 },
      config: { kind: 'ws', fanOutLimit: 0, stickySessions: true },
    });
    expect(ws.config).toEqual({ kind: 'ws', fanOutLimit: 1, stickySessions: true });

    const lb = normalizeNode({
      id: 'lb',
      type: 'load_balancer',
      label: 'LB',
      replicas: 1,
      position: { x: 0, y: 0 },
      config: { kind: 'lb', algorithm: 'least_conn', healthCheck: true },
    });
    expect(lb.config).toEqual({ kind: 'lb', algorithm: 'least_conn', healthCheck: true });
  });

  it('clamps absolute workload fields and derives readRatio from read/write RPS', () => {
    const sim = normalizeSimulation({
      running: true,
      speed: 2,
      traffic: 3,
      readRatio: 50,
      rps: 50_000,
      readRps: 40_000,
      writeRps: 10_000,
      targetAvailability: 99.9,
      growthFactor: 10,
    });
    expect(sim.rps).toBe(50_000);
    expect(sim.readRps).toBe(40_000);
    expect(sim.writeRps).toBe(10_000);
    expect(sim.readRatio).toBe(80);
    expect(sim.targetAvailability).toBe(99.9);
    expect(hasAbsoluteWorkload(sim)).toBe(true);
    expect(resolveIngressRps(sim)).toBe(50_000);
  });

  it('resolveIngressRps maps traffic levels to realistic RPS tiers when absolute unset', () => {
    const sim = normalizeSimulation({ traffic: 2, readRatio: 80 });
    expect(hasAbsoluteWorkload(sim)).toBe(false);
    expect(resolveIngressRps(sim)).toBe(2_000);
  });
});
