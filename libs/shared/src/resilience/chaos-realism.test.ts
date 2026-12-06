import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import { evaluateSimulation } from '../simulation/evaluate-simulation';

const at = { x: 0, y: 0 };
const n = (id: string, type: ComponentNode['type'], extra: Partial<ComponentNode> = {}): ComponentNode =>
  ({ id, type, label: id, replicas: 1, position: at, ...extra }) as ComponentNode;
const e = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, direction: 'forward' as const });

function sql(replicationFactor: number): ComponentNode {
  return n('db', 'sql_db', {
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

function web(opts: { appReplicas: number; dbRf: number; gatewayRetries?: number; cdn?: boolean; cacheHit?: number }): ArchitectureGraph {
  const nodes: ComponentNode[] = [n('client', 'client_web')];
  const edges = [];
  let head = 'client';
  if (opts.cdn) {
    nodes.push(n('cdn', 'cdn', { config: { kind: 'cdn', hitRate: 95, ttlSeconds: 3600, edgeRegions: 20 } }));
    edges.push(e(head, 'cdn'));
    head = 'cdn';
  }
  if (opts.gatewayRetries != null) {
    nodes.push(n('gw', 'api_gateway', { config: { kind: 'api_gateway', authRequired: false, timeoutMs: 3_000, retryMax: opts.gatewayRetries } }));
    edges.push(e(head, 'gw'));
    head = 'gw';
  }
  nodes.push(n('lb', 'load_balancer', { config: { kind: 'lb', algorithm: 'round_robin', healthCheck: true } }));
  nodes.push(n('app', 'app_server', { replicas: opts.appReplicas }));
  nodes.push(sql(opts.dbRf));
  edges.push(e(head, 'lb'), e('lb', 'app'), e('app', 'db'));
  if (opts.cacheHit != null) {
    nodes.push(n('cache', 'cache_redis', { config: { kind: 'cache', hitRate: opts.cacheHit, eviction: 'lru', maxMemoryGb: 8 } }));
    edges.push(e('app', 'cache'));
  }
  return { nodes, edges, simulation: { running: true, speed: 1, traffic: 1, readRatio: 90, readRps: 900, writeRps: 100 } };
}

describe('chaos behaves like production', () => {
  it('an instance crash takes a single-instance tier down but not a replicated one', () => {
    const fragile = evaluateSimulation(web({ appReplicas: 1, dbRf: 1 }), { eventId: 'instance_crash', targetNodeId: 'app' });
    const sturdy = evaluateSimulation(web({ appReplicas: 3, dbRf: 1 }), { eventId: 'instance_crash', targetNodeId: 'app' });
    expect(fragile.availability).toBeLessThan(1);
    expect(sturdy.availability).toBeGreaterThan(99);
  });

  it('an AZ failure is survived only with replicas spread across zones and a replicated database', () => {
    const fragile = evaluateSimulation(web({ appReplicas: 1, dbRf: 1 }), { eventId: 'az_failure' });
    const sturdy = evaluateSimulation(web({ appReplicas: 3, dbRf: 2 }), { eventId: 'az_failure' });
    expect(fragile.availability).toBeLessThan(1);
    expect(sturdy.availability).toBeGreaterThan(99);
  });

  it('gateway retries absorb a flapping connection, up to the retry budget', () => {
    const noRetry = evaluateSimulation(web({ appReplicas: 3, dbRf: 2, gatewayRetries: 0 }), { eventId: 'connection_flap', targetNodeId: 'app' });
    const retry = evaluateSimulation(web({ appReplicas: 3, dbRf: 2, gatewayRetries: 2 }), { eventId: 'connection_flap', targetNodeId: 'app' });
    expect(noRetry.availability).toBeLessThan(85);
    expect(retry.availability).toBeGreaterThan(noRetry.availability + 10);
    expect(retry.availability).toBeLessThanOrEqual(noRetry.availability * 1.2 * 1.001);
    expect(retry.p99LatencyMs).toBeGreaterThan(noRetry.p99LatencyMs);
  });

  it('a CDN hides added network latency for cached reads', () => {
    const origin = evaluateSimulation(web({ appReplicas: 3, dbRf: 2 }), { eventId: 'high_latency' });
    const edge = evaluateSimulation(web({ appReplicas: 3, dbRf: 2, cdn: true }), { eventId: 'high_latency' });
    expect(origin.readLatency.p50).toBeGreaterThan(200);
    expect(edge.readLatency.p50).toBeLessThan(50);
  });

  it('a cache stampede overloads a database sized for cache-filtered traffic', () => {
    const graph = web({ appReplicas: 3, dbRf: 1, cacheHit: 95 });
    const sim = { ...graph.simulation!, readRps: 9_000, writeRps: 300 };
    const calm = evaluateSimulation({ ...graph, simulation: sim });
    const stampede = evaluateSimulation({ ...graph, simulation: sim }, { eventId: 'cache_stampede' });
    expect(calm.nodes.db).not.toBe('hot');
    expect(stampede.nodes.db).toBe('hot');
    expect(stampede.availability).toBeLessThan(calm.availability);
  });

  it('a region outage leaves only edge-cached reads answering', () => {
    const result = evaluateSimulation(web({ appReplicas: 3, dbRf: 2, cdn: true }), { eventId: 'dc_failure' });
    expect(result.availability).toBeGreaterThan(50);
    expect(result.availability).toBeLessThan(95);
  });

  it('packet loss shows up as tail latency, not as instant errors', () => {
    const base = evaluateSimulation(web({ appReplicas: 3, dbRf: 2 }));
    const lossy = evaluateSimulation(web({ appReplicas: 3, dbRf: 2 }), { eventId: 'packet_loss' });
    expect(lossy.p99LatencyMs).toBeGreaterThan(base.p99LatencyMs + 150);
    expect(lossy.availability).toBeGreaterThan(99);
  });
});
