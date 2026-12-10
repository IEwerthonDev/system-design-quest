import type { ArchitectureGraph, ComponentConfig, ComponentNode, ConnectionEdge, EdgeIntent } from '../../schema/architecture-graph';
import type { ComponentType } from '../../schema/component-types';
import type { BudgetWorkload } from '../../schema/problem';
import { cacheHitRate, DEFAULT_CACHE_TTL_SECONDS, percent1 } from '../../simulation/cache-hit-rate';
import type { Hint, MissionText, MissionWorkload, Predicate } from '../types';

/** Builders shared by the mission sheets and their reference designs. */
export const t = (pt: string, en: string): MissionText => ({ 'pt-BR': pt, en });

export const hints = (l1: MissionText, l2: MissionText, l3: MissionText, focus?: Hint['focus']): [Hint, Hint, Hint] => [
  { level: 1, text: l1 },
  { level: 2, text: l2, ...(focus ? { focus } : {}) },
  { level: 3, text: l3 },
];

export function n(id: string, type: ComponentType, replicas = 1, config?: ComponentConfig, label?: string): ComponentNode {
  return { id, type, label: label ?? id, replicas, position: { x: 0, y: 0 }, ...(config ? { config } : {}) };
}

export function e(from: string, to: string, intent?: EdgeIntent): ConnectionEdge {
  return { id: `${from}-${to}`, from, to, direction: 'forward', ...(intent ? { intent } : {}) };
}

/** A reference drawing laid out left to right, four cards per column. */
export function design(nodes: ComponentNode[], edges: ConnectionEdge[]): ArchitectureGraph {
  const placed = nodes.map((node, i) => ({ ...node, position: { x: Math.floor(i / 4) * 240, y: (i % 4) * 160 } }));
  return { nodes: placed, edges, simulation: { running: false, speed: 1, traffic: 1, readRatio: 80 } };
}

export const sql = (shardCount = 1, replicationFactor = 1, consistency: 'strong' | 'eventual' = 'strong'): ComponentConfig => ({
  kind: 'sql_db',
  shardCount,
  partitioningStrategy: 'hash',
  keySkew: 0,
  accessPattern: 'read_write',
  topologyRole: 'primary',
  replicationFactor,
  consistency,
});

export const nosql = (shardCount: number, model: 'document' | 'kv' | 'wide_column' = 'wide_column'): ComponentConfig => ({
  kind: 'nosql_db',
  accessPattern: 'read_write',
  topologyRole: 'primary',
  model,
  shardCount,
  consistency: 'quorum',
});

/** A cache sized in memory and TTL; its hit rate follows from them (derived, never typed in). */
export const cache = (maxMemoryGb = 4, extra: { geoIndex?: boolean; ttlSeconds?: number } = {}): ComponentConfig => {
  const ttlSeconds = extra.ttlSeconds ?? DEFAULT_CACHE_TTL_SECONDS;
  return {
    kind: 'cache',
    hitRate: percent1(cacheHitRate({ maxMemoryGb, ttlSeconds }).hitRate),
    eviction: 'lru',
    maxMemoryGb,
    ttlSeconds,
    ...(extra.geoIndex ? { geoIndex: true } : {}),
  };
};

export const limiter = (scope: 'ip' | 'user' | 'global', limitPerSec = 100): ComponentConfig => ({
  kind: 'rate_limiter',
  algorithm: 'token_bucket',
  limitPerSec,
  scope,
});

/** Retries no API Gateway sem tempestade (AD-140): até 2 retries em todo Gateway, ou o Circuit breaker em todos. */
export const retryStormGuarded: Predicate = {
  kind: 'any',
  of: [
    { kind: 'config', type: 'api_gateway', field: 'retryMax', cmp: 'lte', value: 2, all: true },
    { kind: 'config', type: 'api_gateway', field: 'circuitBreaker', cmp: 'eq', value: true, all: true },
  ],
};

export const gateway = (retryMax = 2, timeoutMs = 3000): ComponentConfig => ({ kind: 'api_gateway', authRequired: true, timeoutMs, retryMax });

export const mq = (partitionCount = 3): ComponentConfig => ({ kind: 'mq', durability: 'disk', partitionCount, delivery: 'at_least_once' });

export const kafka = (partitionCount = 3): ComponentConfig => ({
  kind: 'kafka',
  durability: 'disk',
  partitionCount,
  retentionHours: 168,
  replicationFactor: 3,
});

export const worker = (concurrency = 4, dlq = false, idempotency = false): ComponentConfig => ({ kind: 'worker', concurrency, dlq, ...(idempotency ? { idempotency } : {}) });

/** App Server or service config with idempotency on (AD-142): a repeated key returns the saved response. */
export const idempotentService = (): ComponentConfig => ({ kind: 'compute', stateless: true, maxRpsPerReplica: 0, idempotency: true });

export const ws = (connectionsPerReplica?: number): ComponentConfig => ({
  kind: 'ws',
  fanOutLimit: 10_000,
  stickySessions: true,
  ...(connectionsPerReplica ? { connectionsPerReplica } : {}),
});

/** The mission load as a cost-cap reference load (AD-051), so the cap is priced at the same traffic as the goals. */
export function budgetLoad(w: MissionWorkload): BudgetWorkload {
  const read = Math.round((w.totalRps * w.readRatio) / 100);
  const fanOut = w.fanOut ? (Array.isArray(w.fanOut) ? w.fanOut : [w.fanOut]) : [];
  return {
    readRps: read,
    writeRps: w.totalRps - read,
    ...(w.excessShare ? { excessShare: w.excessShare } : {}),
    ...(fanOut.length ? { fanOut: [...fanOut] } : {}),
    ...(w.flows?.length ? { flows: w.flows.map((f) => ({ id: f.id, share: f.share, readRatio: f.readRatio, entry: typeof f.entry === 'string' ? [f.entry] : [...f.entry] })) } : {}),
    ...(w.connections ? { concurrentUsers: w.connections } : {}),
  };
}
