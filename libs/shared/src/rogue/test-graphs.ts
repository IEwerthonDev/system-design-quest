import type { ArchitectureGraph, ComponentConfig, ComponentNode } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { defaultConfigForType } from '../schema/normalize-graph';

type NodeSpec = [id: string, type: ComponentType, replicas?: number, config?: Partial<ComponentConfig>];

/** Small drawings for the Ultimato tests: nodes as tuples, edges as "from>to". */
export function drawing(nodes: NodeSpec[], edges: string[]): ArchitectureGraph {
  return {
    nodes: nodes.map(([id, type, replicas, config], i): ComponentNode => ({
      id,
      type,
      label: id,
      replicas: replicas ?? 1,
      ...(config ? { config: { ...defaultConfigForType(type), ...config } as ComponentConfig } : {}),
      position: { x: i * 120, y: 0 },
    })),
    edges: edges.map((e, i) => {
      const [from, to] = e.split('>') as [string, string];
      return { id: `e${i}`, from, to, direction: 'forward' as const };
    }),
    simulation: { running: false, speed: 1, traffic: 1, readRatio: 80, rps: 3000, readRps: 2400, writeRps: 600 },
  };
}

/** Bare drawing with a lone SQL primary (no replica): prerequisites and the steady-state single point of failure. */
export const START = drawing(
  [['client', 'client_web'], ['lb', 'load_balancer'], ['app', 'app_server', 2], ['sql', 'sql_db']],
  ['client>lb', 'lb>app', 'app>sql'],
);

export const CACHED = drawing(
  [['client', 'client_web'], ['lb', 'load_balancer'], ['app', 'app_server', 3], ['cache', 'cache_redis'], ['sql', 'sql_db', 1, { kind: 'sql_db', replicationFactor: 2 }]],
  ['client>lb', 'lb>app', 'app>cache', 'app>sql'],
);

/** Seeded random drawings for property tests: a client, then optional edge, traffic, compute, cache, stores and queues. */
export function randomDrawing(rand: () => number): ArchitectureGraph {
  const nodes: NodeSpec[] = [['client', 'client_web']];
  const edges: string[] = [];
  const chance = (p: number) => rand() < p;
  const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
  let head = 'client';
  const chain = (id: string, type: ComponentType, replicas?: number, config?: Partial<ComponentConfig>) => {
    nodes.push([id, type, replicas, config]);
    edges.push(`${head}>${id}`);
    head = id;
  };
  if (chance(0.3)) chain('cdn', 'cdn');
  if (chance(0.25)) chain('rl', 'rate_limiter', 1, { kind: 'rate_limiter', scope: 'ip', limitPerSec: 100000, algorithm: 'token_bucket' });
  if (chance(0.7)) chain('lb', 'load_balancer', 1, { kind: 'lb', healthCheck: chance(0.8), algorithm: chance(0.5) ? 'round_robin' : 'least_conn' });
  if (chance(0.25)) chain('gw', 'api_gateway', 1, { kind: 'api_gateway', retryMax: int(0, 3), timeoutMs: 3000, authRequired: false });
  const computes: string[] = [];
  if (chance(0.85)) computes.push('app');
  if (chance(0.25)) computes.push('svc');
  if (chance(0.15)) computes.push('fn');
  if (chance(0.1)) computes.push('ws');
  const typeOf: Record<string, ComponentType> = { app: 'app_server', svc: 'microservice', fn: 'serverless', ws: 'websocket_gateway' };
  for (const id of computes) {
    nodes.push([id, typeOf[id]!, typeOf[id] === 'serverless' ? 1 : int(1, 5)]);
    edges.push(`${head}>${id}`);
  }
  const front = computes[0] ?? head;
  if (chance(0.4)) {
    nodes.push(['cache', 'cache_redis', int(1, 2), { kind: 'cache', hitRate: int(50, 98), eviction: 'lru', maxMemoryGb: 4 }]);
    if (chance(0.8)) edges.push(`${front}>cache`);
  }
  if (chance(0.8)) {
    nodes.push(['sql', 'sql_db', 1, { kind: 'sql_db', replicationFactor: int(1, 3), shardCount: int(1, 3), keySkew: int(0, 30) }]);
    edges.push(`${front}>sql`);
  }
  if (chance(0.2)) {
    nodes.push(['nosql', 'nosql_db', 1, { kind: 'nosql_db', shardCount: int(1, 3) }]);
    edges.push(`${front}>nosql`);
  }
  if (chance(0.25)) {
    const queue: ComponentType = chance(0.5) ? 'message_queue' : 'kafka';
    nodes.push(['q', queue, 1, { kind: queue === 'kafka' ? 'kafka' : 'mq', durability: chance(0.5) ? 'memory' : 'disk' } as Partial<ComponentConfig>]);
    edges.push(`${front}>q`);
    if (chance(0.8)) {
      nodes.push(['w', 'worker', int(1, 3), { kind: 'worker', concurrency: 8, dlq: chance(0.5) }]);
      edges.push('q>w');
    }
  }
  return drawing(nodes, edges);
}
