import type { ArchitectureGraph, ComponentNode, PressureLevel } from '../schema/architecture-graph';
import { normalizeGraph } from '../schema/normalize-graph';
import type { ChaosEventId } from './failure-catalog';
import { getChaosEvent } from './failure-catalog';

export interface ChaosContext {
  eventId: ChaosEventId;
  targetNodeId?: string;
  /** Strength of a scalable event: the ingress multiplier of traffic_surge (default 5). */
  magnitude?: number;
}

export interface ChaosEffects {
  /** 0 = node unreachable, 0.5 = half the fleet gone. */
  capacityMultiplierByNode: Record<string, number>;
  /** Service time multiplier (slow disk, CPU starvation, degraded instance). */
  serviceMultiplierByNode: Record<string, number>;
  /** Fraction of requests failing at the node itself. */
  errorRateByNode: Record<string, number>;
  ingressMultiplier: number;
  hitRateOverride: number | null;
  /** Extra round trip added to every client and origin hop. */
  extraRttMs: number;
  /** Packet loss per network hop; lost packets pay a TCP retransmission timeout. */
  hopLossRate: number;
  /** Whole region offline: only global edge services keep answering. */
  regionOutage: boolean;
  targetNodeId: string | null;
  reasonEn: string;
  reasonPt: string;
}

const CLIENT_TYPES = new Set(['client_web', 'client_mobile']);

export function pickChaosTarget(
  graph: ArchitectureGraph,
  preferredId: string | undefined,
  pressure?: Record<string, PressureLevel>,
): string | null {
  const normalized = normalizeGraph(graph);
  if (normalized.nodes.length === 0) {
    return null;
  }
  if (preferredId && normalized.nodes.some((n) => n.id === preferredId)) {
    return preferredId;
  }
  if (pressure) {
    const hot = normalized.nodes.find((n) => pressure[n.id] === 'hot' && !CLIENT_TYPES.has(n.type));
    if (hot) {
      return hot.id;
    }
    const warn = normalized.nodes.find((n) => pressure[n.id] === 'warn' && !CLIENT_TYPES.has(n.type));
    if (warn) {
      return warn.id;
    }
  }
  const eligible = normalized.nodes.find((n) => !CLIENT_TYPES.has(n.type));
  return eligible?.id ?? normalized.nodes[0]?.id ?? null;
}

const MANAGED_MULTI_AZ = new Set([
  'dns',
  'cdn',
  'object_storage',
  'load_balancer',
  'api_gateway',
  'pub_sub',
  'serverless',
  'monitoring',
  'logging',
  'notification',
  'nosql_db',
  'waf',
]);

const REGION_SURVIVORS = new Set(['dns', 'cdn']);

function crashMultiplier(node: ComponentNode): number {
  const reps = Math.max(1, node.replicas ?? 1);
  if (reps <= 1) {
    return 0;
  }
  return (reps - 1) / reps;
}

function hasLbWithoutHealthCheck(graph: ArchitectureGraph): boolean {
  return graph.nodes.some((n) => n.config?.kind === 'lb' && !n.config.healthCheck);
}

function zoneLoss(node: ComponentNode): number {
  if (MANAGED_MULTI_AZ.has(node.type) || CLIENT_TYPES.has(node.type)) return 1;
  const c = node.config;
  if (c?.kind === 'sql_db') return c.replicationFactor > 1 ? (c.replicationFactor - 1) / c.replicationFactor : 0;
  if (c?.kind === 'kafka') return c.replicationFactor > 1 ? 1 - 1 / Math.min(3, c.replicationFactor) : 0;
  const reps = Math.max(1, node.replicas ?? 1);
  if (reps <= 1) return 0;
  return 1 - Math.ceil(reps / 3) / reps;
}

function emptyEffects(reasonEn: string, reasonPt: string): ChaosEffects {
  return {
    capacityMultiplierByNode: {},
    serviceMultiplierByNode: {},
    errorRateByNode: {},
    ingressMultiplier: 1,
    hitRateOverride: null,
    extraRttMs: 0,
    hopLossRate: 0,
    regionOutage: false,
    targetNodeId: null,
    reasonEn,
    reasonPt,
  };
}

export function resolveChaosEffects(
  graph: ArchitectureGraph,
  ctx: ChaosContext,
  pressure?: Record<string, PressureLevel>,
): ChaosEffects {
  const def = getChaosEvent(ctx.eventId);
  if (!def) {
    return emptyEffects('Unknown failure', 'Falha desconhecida');
  }

  const normalized = normalizeGraph(graph);
  if (normalized.nodes.length === 0) {
    return emptyEffects('Empty graph', 'Grafo vazio');
  }

  const targetId =
    def.scope === 'targeted'
      ? pickChaosTarget(graph, ctx.targetNodeId, pressure)
      : null;

  const target = targetId ? normalized.nodes.find((n) => n.id === targetId) : undefined;
  const fx = emptyEffects(def.descriptionEn, def.descriptionPt);
  fx.targetNodeId = targetId;
  const cap = fx.capacityMultiplierByNode;
  const slow = fx.serviceMultiplierByNode;
  const err = fx.errorRateByNode;
  const replicasOf = (n: ComponentNode) => Math.max(1, n.replicas ?? 1);
  const redundantData = (n: ComponentNode) =>
    (n.config?.kind === 'sql_db' && n.config.replicationFactor > 1) ||
    (n.config?.kind === 'kafka' && n.config.replicationFactor > 1) ||
    n.type === 'nosql_db' ||
    n.type === 'object_storage';

  switch (ctx.eventId) {
    case 'cpu_spike':
    case 'vm_cpu':
      if (target) {
        cap[target.id] = 0.5;
        slow[target.id] = 2;
      }
      break;
    case 'network_partition':
      if (target) {
        if (redundantData(target) || replicasOf(target) > 1) {
          cap[target.id] = target.config?.kind === 'sql_db' ? 1 : crashMultiplier(target);
          err[target.id] = target.config?.kind === 'sql_db' ? 0.005 : 0;
        } else {
          cap[target.id] = 0;
        }
      }
      break;
    case 'high_latency':
      fx.extraRttMs = 200;
      break;
    case 'connection_flap':
      if (target) err[target.id] = 0.2;
      break;
    case 'instance_crash':
    case 'host_hardware':
      if (target) {
        cap[target.id] = target.config?.kind === 'sql_db' && redundantData(target) ? 1 : crashMultiplier(target);
        if (target.config?.kind === 'sql_db' && redundantData(target)) err[target.id] = 0.005;
        if (replicasOf(target) > 1 && hasLbWithoutHealthCheck(normalized)) {
          err[target.id] = 1 / replicasOf(target);
        }
      }
      break;
    case 'cache_stampede':
      fx.hitRateOverride = 0;
      break;
    case 'traffic_surge':
      fx.ingressMultiplier = ctx.magnitude != null && ctx.magnitude > 0 ? ctx.magnitude : 5;
      break;
    case 'az_failure':
      for (const n of normalized.nodes) {
        const keep = zoneLoss(n);
        if (keep < 1) cap[n.id] = keep;
      }
      break;
    case 'dc_failure':
      fx.regionOutage = true;
      for (const n of normalized.nodes) {
        if (CLIENT_TYPES.has(n.type) || REGION_SURVIVORS.has(n.type)) continue;
        if (n.config?.kind === 'object_storage' && n.config.replication === 'multi_region') continue;
        cap[n.id] = 0;
      }
      break;
    case 'instance_slow':
      if (target) {
        const reps = replicasOf(target);
        const leastConn = normalized.nodes.some((n) => n.config?.kind === 'lb' && n.config.algorithm === 'least_conn');
        slow[target.id] = reps <= 1 ? 5 : leastConn ? 1 + 4 / (reps * 4) : 1 + 4 / reps;
        cap[target.id] = reps <= 1 ? 0.2 : 1 - 0.8 / reps;
      }
      break;
    case 'disk_failure':
      if (target) {
        if (redundantData(target) || replicasOf(target) > 1) {
          cap[target.id] = target.config?.kind === 'sql_db' ? 1 : crashMultiplier(target) || 0.5;
          err[target.id] = 0.002;
        } else {
          cap[target.id] = 0;
        }
      }
      break;
    case 'disk_corruption':
      if (target) err[target.id] = redundantData(target) ? 0.001 : 0.08;
      break;
    case 'storage_iops':
      if (target) {
        cap[target.id] = 0.35;
        slow[target.id] = 3;
      }
      break;
    case 'filesystem':
      if (target) {
        slow[target.id] = 2.5;
        err[target.id] = replicasOf(target) > 1 ? 0.05 / replicasOf(target) : 0.05;
      }
      break;
    case 'cross_region_loss':
      fx.extraRttMs = 120;
      fx.hopLossRate = 0.02;
      break;
    case 'packet_loss':
      fx.hopLossRate = 0.03;
      break;
    default:
      break;
  }
  return fx;
}
