import { neutralChaosEffects, type ChaosEffects } from '../resilience/chaos-modifiers';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import { withHitRate } from '../schema/normalize-graph';
import type { SimulationEvaluation } from '../simulation/evaluate-simulation';
import { roleOf } from '../simulation/traffic-flow';
import { getBoon, type BoonId } from './boons';
import { CURSES, type CurseId, type Tier } from './curses';
import type { CurseInstance } from './effects';
import { buildPrereqContext, nodesMatching } from './prereq';
import type { Ruleset } from './rules';
import type { WaveHooks } from './wave';

export type BoonIntensity = 100 | 75 | 50;

export interface ActiveBoon {
  boonId: BoonId;
  /** First wave it acts on. */
  from: number;
  /** Last wave it acts on; null = until the end of the run (or until consumed). */
  until: number | null;
  charges: number | null;
  intensity: BoonIntensity;
  /** Node (Staff de plantão) or curse (Post-mortem) the boon was aimed at when chosen. */
  target: string | null;
}

const BIG_STRIKES = new Set<CurseId>(['az_outage', 'region_outage']);
const CATALOGUE_ORDER = new Map(CURSES.map((c, i) => [c.id, i]));

export function boonActsOn(boon: ActiveBoon, round: number): boolean {
  return boon.from <= round && (boon.until == null || round <= boon.until);
}

function strength(boon: ActiveBoon): number {
  return boon.intensity / 100;
}

/** Post-mortem: the strongest eligible curse acts one tier lower; at tier I it is suspended (danger ≤ 2) or halved (danger 3). */
export function postmortemCurses(list: CurseInstance[], targetCurse: string | null): CurseInstance[] {
  const out: CurseInstance[] = [];
  for (const c of list) {
    if (c.def.id !== targetCurse) {
      out.push(c);
      continue;
    }
    if (c.tier > 1) out.push({ ...c, tier: (c.tier - 1) as Tier });
    else if (c.def.danger === 3) out.push({ ...c, scale: c.scale * 0.5 });
  }
  return out;
}

/** The curse a Post-mortem would lower now: highest danger × tier, ties by catalogue order, never the zone or region outages. */
export function postmortemTarget(curses: readonly { curseId: CurseId; tier: number }[]): CurseId | null {
  let best: { id: CurseId; score: number; order: number } | null = null;
  for (const c of curses) {
    if (BIG_STRIKES.has(c.curseId)) continue;
    const def = CURSES.find((d) => d.id === c.curseId);
    if (!def) continue;
    const score = def.danger * c.tier;
    const order = CATALOGUE_ORDER.get(c.curseId)!;
    if (!best || score > best.score || (score === best.score && order < best.order)) best = { id: c.curseId, score, order };
  }
  return best?.id ?? null;
}

function capacityBoost(acc: Record<string, number>, id: string, m: number): void {
  acc[id] = (acc[id] ?? 1) * m;
}

/** The boons acting on a wave, as wave hooks (design §13.3), with the per-node cap and the load floor of the ruleset. */
export function boonWaveHooks(boons: readonly ActiveBoon[], round: number, rules: Ruleset): WaveHooks {
  const acting = boons.filter((b) => boonActsOn(b, round));
  if (acting.length === 0) return {};
  const has = (id: BoonId) => acting.find((b) => b.boonId === id);
  const hooks: WaveHooks = {};

  const postmortem = has('postmortem');
  if (postmortem) hooks.curses = (list) => postmortemCurses(list, postmortem.target);

  if (has('runbook')) hooks.strikeSeconds = (c, seconds) => (BIG_STRIKES.has(c.def.id) ? seconds : Math.round(seconds * 0.6));

  if (has('canary')) {
    hooks.strikeScale = (c, start, strikes) => {
      const first = [...strikes]
        .filter((s) => !BIG_STRIKES.has(s.curse.def.id))
        .sort((a, b) => a.start - b.start || CATALOGUE_ORDER.get(a.curse.def.id)! - CATALOGUE_ORDER.get(b.curse.def.id)!)[0];
      return first && first.curse.def.id === c.def.id && first.start === start ? 0.25 : 1;
    };
  }

  hooks.stretch = (g0: ArchitectureGraph, base: SimulationEvaluation) => {
    const cap: Record<string, number> = {};
    const fx = neutralChaosEffects();
    fx.reasonPt = 'Bênção';
    fx.reasonEn = 'Boon';
    const ctx = buildPrereqContext(g0, { round });
    for (const b of acting) {
      const k = strength(b);
      switch (b.boonId) {
        case 'coffee':
          for (const n of g0.nodes) if (roleOf(n) === 'compute') capacityBoost(cap, n.id, 1 + 0.15 * k);
          break;
        case 'pre_scale':
          for (const n of g0.nodes) if (!['store', 'source', 'sink'].includes(roleOf(n))) capacityBoost(cap, n.id, 1 + 0.2 * k);
          break;
        case 'autoscaling':
          for (const n of autoscaledNodes(g0, base)) capacityBoost(cap, n, 1 + 0.2 * k);
          break;
        case 'backpressure':
          for (const n of g0.nodes) if (n.type === 'worker') capacityBoost(cap, n.id, 1 + 0.2 * k);
          break;
        case 'right_index':
          for (const n of g0.nodes) {
            if (n.type !== 'sql_db') continue;
            const service = 1 - 0.25 * k;
            fx.serviceMultiplierByNode[n.id] = service;
            capacityBoost(cap, n.id, 1 / service);
          }
          break;
        case 'staff_oncall':
          if (b.target && g0.nodes.some((n) => n.id === b.target)) capacityBoost(cap, b.target, 1 + 0.4 * k);
          break;
        case 'feature_flag':
          fx.ingressMultiplier *= 1 - 0.13 * k;
          break;
        default:
          break;
      }
    }
    for (const [id, m] of Object.entries(cap)) fx.capacityMultiplierByNode[id] = Math.min(rules.boons.capPerNode, m);
    fx.ingressMultiplier = Math.max(rules.boons.loadFloor, fx.ingressMultiplier);
    const warm = has('warm_cache');
    const readCaches = warm ? new Set(nodesMatching({ type: 'cache_redis' }, ctx, 'read').map((n) => n.id)) : new Set<string>();
    const breaker = has('circuit_breaker_boon');
    const pair = has('pair_programming');
    return {
      extraChaos: [fx] as ChaosEffects[],
      preTransforms: warm
        ? [
            (g: ArchitectureGraph) => {
              for (const n of g.nodes) {
                if (readCaches.has(n.id) && n.config?.kind === 'cache') n.config = withHitRate(n.config, 100 - (100 - n.config.hitRate) * (1 - 0.25 * strength(warm)));
              }
              return g;
            },
          ]
        : [],
      extraRelics: breaker ? ['circuit_breaker'] : [],
      curseErrorScale: pair ? 0.67 : 1,
    };
  };

  const preScale = has('pre_scale');
  const autoscaling = has('autoscaling');
  const darkMode = has('dark_mode');
  if (preScale || autoscaling || darkMode) {
    hooks.costByNode = (g0, cost, base) => {
      const out = { ...cost };
      const hot = autoscaling ? new Set(autoscaledNodes(g0, base)) : new Set<string>();
      for (const n of g0.nodes) {
        if (out[n.id] == null) continue;
        if (preScale && !['store', 'source', 'sink'].includes(roleOf(n))) out[n.id] = out[n.id]! * (1 + 0.15 * strength(preScale));
        if (autoscaling && hot.has(n.id)) out[n.id] = out[n.id]! * (1 + 0.2 * strength(autoscaling));
        if (darkMode) out[n.id] = out[n.id]! * 0.96;
      }
      return out;
    };
  }
  if (has('cloud_credits')) hooks.capMultiplier = 1.12;
  return hooks;
}

/** Compute nodes running at 70 % or more at the wave's load: where Autoscaling adds capacity (and cost). */
export function autoscaledNodes(g0: ArchitectureGraph, base: SimulationEvaluation): string[] {
  return g0.nodes.filter((n) => roleOf(n) === 'compute' && Math.round((base.runtime[n.id]?.utilization ?? 0) * 100) >= 70).map((n) => n.id);
}

export function isBoonId(id: string): id is BoonId {
  return getBoon(id) != null;
}
