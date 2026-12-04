import type { ConnectionEdge, ComponentNode, SimulationSettings } from '../schema/architecture-graph';
import {
  CDN_EDGE_RTT_MS,
  DEFAULT_CLIENT_RTT_MS,
  INTRA_DC_HOP_MS,
  profileOf,
} from './component-profiles';
import {
  mixture,
  point,
  scale,
  sequence,
  shift,
  truncateAt,
  type LatencyDistribution,
} from './latency-distribution';
import { serversOf } from './node-capacity';
import { meanWaitMs, nodeTimeDistribution, redundantAvailability } from './queueing';
import {
  asideCache,
  cacheFronting,
  forwardEdges,
  hitRateOf,
  roleOf,
  type FlowContext,
  type NodeFlow,
} from './traffic-flow';

export type OpKind = 'read' | 'write';

const CLIENT_TIMEOUT_MS = 30_000;

export interface PathInputs {
  ctx: FlowContext;
  flows: Record<string, NodeFlow>;
  sim: SimulationSettings;
  latencyFloorMs: number;
  failoverEnabled: boolean;
}

export function nodeServiceMs(node: ComponentNode, kind: OpKind): number {
  const profile = profileOf(node.type);
  let ms = kind === 'read' ? profile.readServiceMs : profile.writeServiceMs;
  const c = node.config;
  if (c?.kind === 'sql_db' && kind === 'write' && c.consistency === 'strong' && c.replicationFactor > 1) {
    ms += 1.5;
  }
  if (c?.kind === 'nosql_db') {
    ms += c.consistency === 'all' ? 3 : c.consistency === 'quorum' ? 1 : 0;
  }
  if (c?.kind === 'object_storage' && c.storageClass === 'cold' && kind === 'read') {
    ms += 120;
  }
  return ms;
}

export function nodeAvailability(node: ComponentNode, kind: OpKind, failover: boolean): number {
  const a = profileOf(node.type).instanceAvailability;
  const c = node.config;
  if (c?.kind === 'sql_db') {
    if (kind === 'write') {
      return c.replicationFactor > 1 && failover ? 1 - (1 - a) * 0.1 : a;
    }
    return redundantAvailability(a, Math.max(1, c.replicationFactor) * Math.max(1, node.replicas ?? 1), failover);
  }
  if (c?.kind === 'nosql_db') {
    if (c.consistency === 'all') return Math.pow(a, 3);
    if (c.consistency === 'quorum') return 3 * a * a - 2 * a * a * a;
    return redundantAvailability(a, 3, true);
  }
  return redundantAvailability(a, Math.max(1, node.replicas ?? 1), failover);
}

export function nodeOwnMeanMs(inputs: PathInputs, node: ComponentNode, kind: OpKind): number {
  const flow = inputs.flows[node.id]!;
  const service = nodeServiceMs(node, kind);
  const wait = roleOf(node) === 'queue' ? 0 : meanWaitMs(service, flow.utilization, serversOf(node));
  return Math.max(service + wait, inputs.latencyFloorMs > 0 && roleOf(node) !== 'source' ? inputs.latencyFloorMs : 0);
}

function ownDistribution(inputs: PathInputs, node: ComponentNode, kind: OpKind): LatencyDistribution {
  if (roleOf(node) === 'source') return point(0);
  const flow = inputs.flows[node.id]!;
  const service = nodeServiceMs(node, kind);
  const wait = roleOf(node) === 'queue' ? 0 : meanWaitMs(service, flow.utilization, serversOf(node));
  let dist = nodeTimeDistribution(service, wait);
  if (inputs.latencyFloorMs > 0) {
    dist = dist.map((b) => ({ p: b.p, ms: Math.max(b.ms, inputs.latencyFloorMs) }));
  }
  const offered = flow.offered.r + flow.offered.w;
  const servedFrac = roleOf(node) === 'queue' || offered <= 0 ? 1 : (flow.served.r + flow.served.w) / offered;
  return scale(dist, nodeAvailability(node, kind, inputs.failoverEnabled) * servedFrac);
}

function transferMs(sim: SimulationSettings): number {
  const kb = sim.avgResponseKb ?? 0;
  const mbps = sim.bandwidthMbps ?? 0;
  return kb > 0 && mbps > 0 ? (kb * 8) / mbps : 0;
}

function hopMs(inputs: PathInputs, from: ComponentNode, to: ComponentNode): number {
  const rtt = inputs.sim.networkLatencyMs ?? DEFAULT_CLIENT_RTT_MS;
  if (roleOf(from) === 'source') {
    return (to.type === 'cdn' ? Math.min(rtt, CDN_EDGE_RTT_MS) : rtt) + transferMs(inputs.sim);
  }
  if (from.type === 'cdn') return rtt;
  return INTRA_DC_HOP_MS;
}

export function createPathEvaluator(inputs: PathInputs) {
  const memo = new Map<string, LatencyDistribution>();
  const { ctx } = inputs;
  const nodeOf = (id: string) => ctx.nodes.get(id)!;

  const via = (from: ComponentNode, edge: ConnectionEdge, kind: OpKind): LatencyDistribution =>
    shift(path(nodeOf(edge.to), kind), hopMs(inputs, from, nodeOf(edge.to)));

  const syncEdges = (id: string) => forwardEdges(ctx, id).filter((e) => roleOf(nodeOf(e.to)) !== 'sink');

  const routed = (from: ComponentNode, edges: ConnectionEdge[], kind: OpKind): LatencyDistribution => {
    if (edges.length === 0) return point(0);
    return mixture(edges.map((e) => ({ weight: 1 / edges.length, dist: via(from, e, kind) })));
  };

  function computePath(node: ComponentNode, kind: OpKind, own: LatencyDistribution): LatencyDistribution {
    const edges = syncEdges(node.id);
    const isStoreType = (n: ComponentNode) => n.type === 'sql_db' || n.type === 'nosql_db';
    const stores = edges.filter((e) => isStoreType(nodeOf(e.to)));
    const accepts = (e: ConnectionEdge, k: OpKind) => {
      const c = nodeOf(e.to).config;
      if (c?.kind !== 'sql_db' && c?.kind !== 'nosql_db') return true;
      return k === 'read' ? c.accessPattern !== 'write' : c.accessPattern !== 'read' && c.topologyRole !== 'replica';
    };
    let dist = own;

    if (kind === 'read') {
      const cache = asideCache(ctx, node.id);
      const fronted = cacheFronting(ctx, node.id);
      const readers = stores.filter((e) => accepts(e, 'read') && !fronted.has(e.to));
      const storeRead = readers.length > 0 ? routed(node, readers, 'read') : null;
      if (cache) {
        const cacheEdge = edges.find((e) => e.to === cache.id)!;
        const cachePath = via(node, cacheEdge, 'read');
        if (storeRead) {
          const h = hitRateOf(cache);
          dist = sequence(dist, mixture([
            { weight: h, dist: cachePath },
            { weight: 1 - h, dist: sequence(cachePath, storeRead) },
          ]));
        } else {
          dist = sequence(dist, cachePath);
        }
      } else if (storeRead) {
        dist = sequence(dist, storeRead);
      }
    } else {
      const writers = stores.filter((e) => accepts(e, 'write'));
      const targets = writers.length > 0 ? writers : stores;
      if (targets.length > 0) dist = sequence(dist, routed(node, targets, 'write'));
    }

    for (const e of edges) {
      if (stores.includes(e)) continue;
      const t = nodeOf(e.to);
      if (t.type === 'cache_redis') {
        if (kind === 'write') dist = sequence(dist, via(node, e, 'write'));
        continue;
      }
      const role = roleOf(t);
      if (role === 'queue') {
        if (kind === 'write') dist = sequence(dist, via(node, e, 'write'));
        continue;
      }
      if (t.type === 'search_engine' && kind === 'write') continue;
      if (t.type === 'cdn') continue;
      if (role === 'consumer') continue;
      dist = sequence(dist, via(node, e, kind));
    }
    return dist;
  }

  function path(node: ComponentNode, kind: OpKind): LatencyDistribution {
    const key = `${node.id}:${kind}`;
    const cached = memo.get(key);
    if (cached) return cached;
    memo.set(key, point(0));

    const own = ownDistribution(inputs, node, kind);
    let dist: LatencyDistribution;
    switch (roleOf(node)) {
      case 'source':
      case 'distributor':
        dist = sequence(own, routed(node, syncEdges(node.id), kind));
        break;
      case 'edge_cache': {
        const origin = routed(node, syncEdges(node.id), kind);
        if (kind === 'write') {
          dist = sequence(own, origin);
        } else {
          const h = hitRateOf(node);
          dist = mixture([
            { weight: h, dist: own },
            { weight: 1 - h, dist: sequence(own, origin) },
          ]);
        }
        break;
      }
      case 'cache': {
        const stores = syncEdges(node.id).filter((e) => roleOf(nodeOf(e.to)) === 'store');
        if (kind === 'read' && stores.length > 0) {
          const h = hitRateOf(node);
          dist = mixture([
            { weight: h, dist: own },
            { weight: 1 - h, dist: sequence(own, routed(node, stores, 'read')) },
          ]);
        } else {
          dist = own;
        }
        break;
      }
      case 'compute':
        dist = computePath(node, kind, own);
        break;
      default:
        dist = own;
    }

    const cfg = node.config;
    if (cfg?.kind === 'api_gateway' && cfg.timeoutMs > 0) {
      dist = truncateAt(dist, cfg.timeoutMs);
    }
    if (roleOf(node) === 'source') {
      dist = truncateAt(dist, CLIENT_TIMEOUT_MS);
    }
    memo.set(key, dist);
    return dist;
  }

  return { path: (id: string, kind: OpKind) => path(nodeOf(id), kind) };
}
