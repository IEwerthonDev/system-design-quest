import {
  composeChaosEffects,
  CORRUPTION_ERROR_PROTECTED,
  CORRUPTION_ERROR_UNPROTECTED,
  corruptionProtected,
  neutralChaosEffects,
  resolveChaosEffects,
  scaleChaosEffects,
  type ChaosEffects,
} from '../resilience/chaos-modifiers';
import type { ArchitectureGraph, ComponentConfig, ComponentNode, SimulationSettings } from '../schema/architecture-graph';
import { resolveIngressRps, withHitRate } from '../schema/normalize-graph';
import { effectiveShards } from '../simulation/node-capacity';
import { roleOf } from '../simulation/traffic-flow';
import { getCurse, type CurseDef, type CurseId, type Tier } from './curses';
import type { RelicId } from './relics';

export interface ActiveCurse {
  curseId: CurseId;
  tier: Tier;
  targetNodeId: string | null;
  /** Round whose crossroads bound it. */
  since: number;
}

/** A curse as it acts in one stretch of a wave. */
export interface CurseInstance {
  def: CurseDef;
  tier: Tier;
  targetId: string | null;
  /** Intensity: 1 = as the tier says; Canary and Post-mortem lower it. */
  scale: number;
  /** Third of the wave for progressive curses. */
  third: 0 | 1 | 2;
}

export interface SloSpec {
  availability: number;
  p99Ms: number;
}

const BREAKER_RETRY_BUDGET_PCT = 10;
const RECONNECT_LOSS = 0.6;
const RECONNECT_LOSS_PACED = 0.1;
const REPLICA_LAG_SHARE: readonly [number, number, number] = [0.1, 0.25, 0.5];

/** Share of the reads on a lagging replica that follow a write the replica has not applied yet. */
export function replicaLagShare(tier: Tier): number {
  return REPLICA_LAG_SHARE[tier - 1]!;
}
const TIER_K: Record<Tier, number> = { 1: 0.5, 2: 1, 3: 1.5 };

export function tierK(tier: Tier): number {
  return TIER_K[tier];
}

function byTier<T>(tier: Tier, values: readonly [T, T, T]): T {
  return values[tier - 1]!;
}

function cloneGraph(g: ArchitectureGraph): ArchitectureGraph {
  return {
    nodes: g.nodes.map((n) => ({ ...n, position: { ...n.position }, ...(n.config ? { config: { ...n.config } as ComponentConfig } : {}) })),
    edges: g.edges.map((e) => ({ ...e })),
    simulation: g.simulation ? { ...g.simulation } : g.simulation,
  };
}

function nodeOf(g: ArchitectureGraph, id: string | null): ComponentNode | undefined {
  return id == null ? undefined : g.nodes.find((n) => n.id === id);
}

function replicasOf(n: ComponentNode): number {
  return Math.max(1, n.replicas ?? 1);
}

function lerp(from: number, to: number, s: number): number {
  return from + (to - from) * s;
}

function effects(def: CurseDef): ChaosEffects {
  const fx = neutralChaosEffects();
  fx.reasonPt = def.namePt;
  fx.reasonEn = def.nameEn;
  return fx;
}

function setHitRate(node: ComponentNode, target: (hit: number) => number, s: number, floor: number | null): void {
  const c = node.config;
  if (c?.kind !== 'cache' && c?.kind !== 'cdn') return;
  const full = floor == null ? target(c.hitRate) : Math.max(Math.min(c.hitRate, floor), target(c.hitRate));
  node.config = withHitRate(c, lerp(c.hitRate, full, s));
}

/** Config and workload changes of a curse, on a copy of the drawing (the player's drawing never changes). */
export function applyCurseTransform(g: ArchitectureGraph, inst: CurseInstance, relics: ReadonlySet<RelicId>): ArchitectureGraph {
  const { def, tier, scale: s } = inst;
  const target = nodeOf(g, inst.targetId);
  const coalesce = relics.has('coalescing') ? 50 : null;
  switch (def.id) {
    case 'cache_stampede':
    case 'cdn_purge':
      if (target) setHitRate(target, (h) => h * (1 - Math.min(1, tierK(tier))), s, coalesce);
      return g;
    case 'eviction_storm':
      if (target) setHitRate(target, (h) => h * byTier(tier, [0.85, 0.7, 0.5]), s, null);
      return g;
    case 'hot_key':
      if (target?.config?.kind === 'sql_db') target.config = { ...target.config, keySkew: Math.min(100, lerp(target.config.keySkew, target.config.keySkew + 20 * tier, s)) };
      return g;
    case 'replica_lag':
      if (target?.config?.kind === 'sql_db' && target.config.readYourWrites) {
        const rf = target.config.replicationFactor;
        const pinned = rf / (1 + replicaLagShare(tier) * s * (rf - 1));
        target.config = { ...target.config, replicationFactor: Math.max(1, Math.round(pinned)) };
      }
      return g;
    case 'healthcheck_off':
      if (relics.has('health_ward')) return g;
      for (const n of g.nodes) if (n.config?.kind === 'lb') n.config = { ...n.config, healthCheck: false };
      return g;
    case 'retry_storm':
      for (const n of g.nodes) {
        if (n.config?.kind !== 'api_gateway') continue;
        const retryMax = Math.max(n.config.retryMax, Math.round(lerp(n.config.retryMax, byTier(tier, [2, 3, 5]), s)));
        n.config = { ...n.config, retryMax, retryBudgetPct: Math.max(n.config.retryBudgetPct ?? 0, retryMax * 100) };
      }
      return g;
    case 'write_burst': {
      const sim = g.simulation as SimulationSettings;
      const readRatio = Math.max(0, sim.readRatio - 10 * tier * s);
      const total = resolveIngressRps(sim);
      g.simulation = { ...sim, readRatio, readRps: (total * readRatio) / 100, writeRps: (total * (100 - readRatio)) / 100 };
      return g;
    }
    default:
      return g;
  }
}

function lostInstances(fx: ChaosEffects, g: ArchitectureGraph, target: ComponentNode, lost: number, halfErrors: boolean): void {
  const reps = replicasOf(target);
  fx.capacityMultiplierByNode[target.id] = reps <= lost ? 0 : (reps - lost) / reps;
  const lbWithoutCheck = g.nodes.some((n) => n.config?.kind === 'lb' && !n.config.healthCheck);
  if (reps > lost && lbWithoutCheck) fx.errorRateByNode[target.id] = Math.min(1, (lost / reps) * (halfErrors ? 0.5 : 1));
}

/**
 * What an open breaker can still answer: reads the node's cache already holds. Without a fallback a breaker
 * only fails fast; writes never have one.
 */
export function fallbackHitRate(g: ArchitectureGraph, node: ComponentNode): number {
  let best = 0;
  for (const e of g.edges) {
    if (e.from !== node.id) continue;
    const to = g.nodes.find((n) => n.id === e.to);
    if (to?.config?.kind === 'cache') best = Math.max(best, Math.min(1, Math.max(0, to.config.hitRate / 100)));
  }
  return best;
}

const MANAGED_OR_EDGE = new Set(['dns', 'cdn', 'object_storage', 'load_balancer', 'api_gateway', 'pub_sub', 'serverless', 'monitoring', 'logging', 'notification', 'nosql_db', 'waf', 'client_web', 'client_mobile']);

/** Capacity, service, error and traffic effects of a curse, reusing the failure catalogue where it exists. */
export function curseChaos(g: ArchitectureGraph, inst: CurseInstance, relics: ReadonlySet<RelicId>, errorScale = 1): ChaosEffects | null {
  const { def, tier } = inst;
  const k = tierK(tier);
  const target = nodeOf(g, inst.targetId);
  const fromCatalogue = (eventId: Parameters<typeof resolveChaosEffects>[1]['eventId']) => {
    const base = resolveChaosEffects(g, { eventId, targetNodeId: target?.id });
    return { ...base, reasonPt: def.namePt, reasonEn: def.nameEn };
  };
  let fx: ChaosEffects | null = null;
  switch (def.id) {
    case 'crash_compute':
    case 'cache_node_loss':
      if (!target) break;
      fx = effects(def);
      lostInstances(fx, g, target, tier, relics.has('health_ward'));
      break;
    case 'noisy_neighbor':
      if (target) fx = scaleChaosEffects(fromCatalogue('cpu_spike'), k);
      break;
    case 'zombie_instance':
      if (target) fx = scaleChaosEffects(fromCatalogue('instance_slow'), k);
      break;
    case 'memory_leak':
      if (target) {
        fx = effects(def);
        const guarded = target.config?.kind === 'compute' && target.config.memoryLimit === true && target.config.livenessProbe === true;
        if (guarded) {
          if (inst.third === 1) lostInstances(fx, g, target, 1, relics.has('health_ward'));
        } else if (inst.third === 1) {
          const slow = 1 + k;
          fx.serviceMultiplierByNode[target.id] = slow;
          fx.capacityMultiplierByNode[target.id] = 1 / slow;
        } else if (inst.third === 2) {
          lostInstances(fx, g, target, tier + 1, relics.has('health_ward'));
        }
      }
      break;
    case 'cold_start':
      if (target && !relics.has('warm_pool')) {
        fx = effects(def);
        fx.serviceMultiplierByNode[target.id] = 1 + 3 * k;
      }
      break;
    case 'reconnect_storm':
      if (target) {
        fx = effects(def);
        const paced = target.config?.kind === 'ws' && target.config.reconnectBackoff === true;
        fx.capacityMultiplierByNode[target.id] = Math.max(0, 1 - (paced ? RECONNECT_LOSS_PACED : RECONNECT_LOSS) * k);
      }
      break;
    case 'replica_lag':
      if (target?.config?.kind === 'sql_db') {
        fx = effects(def);
        const rf = Math.max(1, target.config.replicationFactor);
        if (!target.config.readYourWrites) fx.staleReadRateByNode[target.id] = (replicaLagShare(tier) * (rf - 1)) / rf;
      }
      break;
    case 'primary_failover':
      if (target) {
        fx = effects(def);
        fx.writeErrorRateByNode[target.id] = 1;
      }
      break;
    case 'hot_key':
      if (target?.config?.kind === 'nosql_db') {
        fx = effects(def);
        const shards = Math.max(1, target.config.shardCount);
        fx.capacityMultiplierByNode[target.id] = effectiveShards(shards, (20 * tier) / 100) / shards;
      }
      break;
    case 'iops_ceiling':
      if (target) fx = scaleChaosEffects(fromCatalogue('storage_iops'), k);
      break;
    case 'missing_index':
      if (target) {
        fx = effects(def);
        const slow = 1 + 2 * k;
        fx.serviceMultiplierByNode[target.id] = slow;
        fx.capacityMultiplierByNode[target.id] = 1 / slow;
      }
      break;
    case 'disk_corruption':
      if (target) {
        fx = effects(def);
        fx.errorRateByNode[target.id] = corruptionProtected(target) ? CORRUPTION_ERROR_PROTECTED : Math.min(1, CORRUPTION_ERROR_UNPROTECTED * k);
      }
      break;
    case 'traffic_surge':
      fx = effects(def);
      fx.ingressMultiplier = byTier(tier, [1.5, 2, 3]);
      break;
    case 'bot_swarm': {
      fx = effects(def);
      const shielded = g.nodes.some((n) => n.type === 'rate_limiter' || n.type === 'waf');
      fx.ingressMultiplier = shielded ? byTier(tier, [1.1, 1.15, 1.2]) : byTier(tier, [1.5, 1.75, 2]);
      fx.surgeIsExcess = true;
      break;
    }
    case 'bad_peering': {
      fx = effects(def);
      const halved = relics.has('edge_amulet') && g.nodes.some((n) => n.type === 'cdn');
      fx.extraRttMs = byTier(tier, [80, 200, 320]) * (halved ? 0.5 : 1);
      break;
    }
    case 'flaky_link':
      if (target) {
        fx = effects(def);
        const e = Math.min(1, 0.2 * k);
        const fallback = relics.has('circuit_breaker') ? fallbackHitRate(g, target) : 0;
        fx.errorRateByNode[target.id] = e * (1 - fallback);
        if (fallback > 0) fx.writeErrorRateByNode[target.id] = 1 - (1 - e) / (1 - e * (1 - fallback));
      }
      break;
    case 'az_outage': {
      const az = fromCatalogue('az_failure');
      if (relics.has('multi_az_sigil')) {
        for (const n of g.nodes) {
          const two = n.config?.kind === 'sql_db' ? n.config.replicationFactor === 2 : replicasOf(n) === 2 && !MANAGED_OR_EDGE.has(n.type);
          if (two && az.capacityMultiplierByNode[n.id] != null) az.capacityMultiplierByNode[n.id] = 2 / 3;
        }
      }
      fx = az;
      break;
    }
    case 'region_outage':
      fx = fromCatalogue('dc_failure');
      break;
    case 'consumer_stall':
      if (target) {
        fx = effects(def);
        fx.capacityMultiplierByNode[target.id] = Math.max(0, 1 - 0.5 * k);
      }
      break;
    case 'poison_message':
      if (target) {
        fx = effects(def);
        const dlq = relics.has('dlq_talisman') || (target.config?.kind === 'worker' && target.config.dlq);
        if (dlq) {
          fx.errorRateByNode[target.id] = 0.005 * k;
        } else {
          fx.errorRateByNode[target.id] = Math.min(1, 0.1 * k);
          fx.capacityMultiplierByNode[target.id] = Math.max(0, 1 - 0.3 * k);
        }
      }
      break;
    case 'broker_amnesia':
      if (target && (target.config?.kind === 'mq' || target.config?.kind === 'kafka') && target.config.durability === 'memory') {
        fx = effects(def);
        fx.capacityMultiplierByNode[target.id] = Math.max(0, 1 - k);
      }
      break;
    default:
      break;
  }
  if (!fx) return null;
  if (errorScale !== 1 && def.errorEffect) {
    fx = { ...fx, errorRateByNode: Object.fromEntries(Object.entries(fx.errorRateByNode).map(([id, e]) => [id, e * errorScale])) };
    if (def.id === 'primary_failover') fx.writeErrorRateByNode = Object.fromEntries(Object.entries(fx.writeErrorRateByNode).map(([id, e]) => [id, e * errorScale]));
  }
  return inst.scale === 1 ? fx : scaleChaosEffects(fx, inst.scale);
}

/** Relic changes on the copy of the drawing, applied after the curses (they clamp what curses raised). */
export function applyRelicTransform(g: ArchitectureGraph, relics: ReadonlySet<RelicId>): ArchitectureGraph {
  for (const n of g.nodes) {
    if (relics.has('circuit_breaker') && n.config?.kind === 'api_gateway') {
      n.config = { ...n.config, retryMax: Math.min(1, n.config.retryMax), retryBudgetPct: Math.min(BREAKER_RETRY_BUDGET_PCT, n.config.retryBudgetPct ?? BREAKER_RETRY_BUDGET_PCT) };
    }
    if (relics.has('dlq_talisman') && n.config?.kind === 'worker') n.config = { ...n.config, dlq: true };
  }
  return g;
}

/** Relic changes that come before the curses act (a better edge cache). */
export function applyRelicPreTransform(g: ArchitectureGraph, relics: ReadonlySet<RelicId>): ArchitectureGraph {
  if (!relics.has('edge_amulet')) return g;
  for (const n of g.nodes) if (n.config?.kind === 'cdn') n.config = withHitRate(n.config, Math.min(100, n.config.hitRate + 5));
  return g;
}

export function relicChaos(g: ArchitectureGraph, relics: ReadonlySet<RelicId>): ChaosEffects | null {
  if (!relics.has('autoscaler') && !relics.has('warm_pool')) return null;
  const fx = neutralChaosEffects();
  for (const n of g.nodes) {
    if (relics.has('autoscaler') && roleOf(n) === 'compute') fx.capacityMultiplierByNode[n.id] = 1.2;
    if (relics.has('warm_pool') && n.type === 'serverless') fx.serviceMultiplierByNode[n.id] = 0.8;
  }
  return fx;
}

/** SLO after the business curses: availability and p99 only ever get stricter. */
export function effectiveSlo(base: SloSpec, curses: readonly CurseInstance[]): SloSpec {
  let { availability, p99Ms } = base;
  for (const c of curses) {
    if (c.def.id === 'sla_contract') availability = Math.max(availability, byTier(c.tier, [99.9, 99.95, 99.99]));
    if (c.def.id === 'latency_slo') p99Ms = Math.min(p99Ms, byTier(c.tier, [200, 150, 100]));
  }
  return { availability, p99Ms };
}

export function curseCapMultiplier(curses: readonly CurseInstance[]): number {
  return curses.reduce((m, c) => (c.def.id === 'cfo_audit' ? m * byTier(c.tier, [0.92, 0.85, 0.78]) : m), 1);
}

/** Monthly cost of the sealed drawing after relic discounts, from the engine's per-node cost. */
export function relicCostByNode(g: ArchitectureGraph, costByNode: Readonly<Record<string, number>>, relics: ReadonlySet<RelicId>): Record<string, number> {
  const out: Record<string, number> = { ...costByNode };
  for (const n of g.nodes) {
    if (out[n.id] == null) continue;
    if (relics.has('reserved') && roleOf(n) === 'compute' && n.type !== 'serverless') out[n.id] = out[n.id]! * 0.7;
    if (relics.has('replica_scroll') && n.config?.kind === 'sql_db' && n.config.replicationFactor >= 2) {
      out[n.id] = (out[n.id]! * (n.config.replicationFactor - 1)) / n.config.replicationFactor;
    }
  }
  return out;
}

export interface ResolvedStretch {
  graph: ArchitectureGraph;
  chaos: ChaosEffects;
}

export interface StretchInput {
  curses: readonly CurseInstance[];
  relics: ReadonlySet<RelicId>;
  /** Multiplier on the errors curses add (Pair programming). */
  curseErrorScale?: number;
  preTransforms?: readonly ((g: ArchitectureGraph) => ArchitectureGraph)[];
  /** After the curses and relics (e.g. a boon that clamps retries). */
  postTransforms?: readonly ((g: ArchitectureGraph) => ArchitectureGraph)[];
  extraChaos?: readonly ChaosEffects[];
  /** Relic effects lent for this wave only (a boon that acts like a relic). */
  extraRelics?: readonly RelicId[];
}

/** Everything active in one stretch of a wave, as one drawing copy and one composed chaos. */
export function resolveStretch(g0: ArchitectureGraph, input: StretchInput): ResolvedStretch {
  const relics = input.extraRelics?.length ? new Set([...input.relics, ...input.extraRelics]) : input.relics;
  let g = applyRelicPreTransform(cloneGraph(g0), input.relics);
  for (const t of input.preTransforms ?? []) g = t(g);
  for (const c of input.curses) g = applyCurseTransform(g, c, relics);
  g = applyRelicTransform(g, relics);
  for (const t of input.postTransforms ?? []) g = t(g);
  const list: ChaosEffects[] = [];
  for (const c of input.curses) {
    const fx = curseChaos(g, c, relics, input.curseErrorScale ?? 1);
    if (fx) list.push(fx);
  }
  const relic = relicChaos(g, input.relics);
  if (relic) list.push(relic);
  list.push(...(input.extraChaos ?? []));
  return { graph: g, chaos: composeChaosEffects(list) };
}

export function curseInstance(active: ActiveCurse, overrides: Partial<Omit<CurseInstance, 'def'>> = {}): CurseInstance {
  const def = getCurse(active.curseId);
  if (!def) throw new Error(`Unknown curse ${active.curseId}`);
  return { def, tier: active.tier, targetId: active.targetNodeId, scale: 1, third: 0, ...overrides };
}

export { cloneGraph };
