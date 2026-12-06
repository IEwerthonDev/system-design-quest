import type { ArchitectureGraph, SimulationSettings } from '../schema/architecture-graph';
import { normalizeGraph } from '../schema/normalize-graph';
import { evaluateSimulation, type SimulationEvaluation } from '../simulation/evaluate-simulation';
import { findHeadroom } from '../simulation/headroom';
import { roleOf } from '../simulation/traffic-flow';
import type { CurseId, Tier } from './curses';
import {
  curseCapMultiplier,
  curseInstance,
  effectiveSlo,
  relicCostByNode,
  resolveStretch,
  type ActiveCurse,
  type CurseInstance,
  type SloSpec,
  type StretchInput,
} from './effects';
import { buildPrereqContext, matches, nodesMatching, type PrereqContext } from './prereq';
import type { RelicId } from './relics';
import { roundCapUsd, roundRps, type Ruleset } from './rules';
import { stream } from './rng';
import { waveDamage, isEfficient, type DamageBreakdown } from './score';

export interface OwnedRelic {
  relicId: RelicId;
  since: number;
  charges: number | null;
}

export interface WaveSegment {
  t0: number;
  t1: number;
  active: CurseId[];
  availability: number;
  p99: number;
  ingressRps: number;
  hottestId: string | null;
  /** Utilization of the hottest node, in whole percent. */
  hottestPct: number;
  /** Percent of the reads answered with old data in this stretch; absent when none. */
  staleReadPct?: number;
}

export interface WaveResult {
  round: number;
  rps: number;
  segments: WaveSegment[];
  availabilityMin: number;
  p99Max: number;
  budgetUsedPct: number;
  p99BreachS: number;
  /** Percent of the wave's reads answered with old data (consistency; outside the error budget). */
  staleReadPct: number;
  costUsd: number;
  capUsd: number;
  slo: SloSpec;
  outcome: 'clean' | 'wounded';
  damage: DamageBreakdown;
  efficient: boolean;
  /** Σ danger × tier of the curses that acted in this wave (score multiplier M). */
  dangerSum: number;
  peakPct: number;
  peakNodeId: string | null;
  bottleneckLabel: string | null;
  /** Bottleneck of the clean drawing (no curses), with withBottleneck. */
  bottleneckId?: string | null;
  /** Label of the hottest node of the wave (with curses), with withBottleneck. */
  peakLabel?: string | null;
  /** Curses that pushed the hottest node in its peak stretch (targeted at it, else every active one), with withBottleneck. */
  peakCurses?: CurseId[];
}

/** What the wave reads from the run. */
export interface WaveState {
  seed: number;
  round: number;
  curses: readonly ActiveCurse[];
  relics: readonly OwnedRelic[];
  bonusCapUsd: number;
}

export interface WaveOptions {
  /** Headroom search for the bottleneck label (about 30 evaluations); previews skip it. */
  withBottleneck?: boolean;
  /** Extra modifiers that act on the wave (boons). */
  hooks?: WaveHooks;
}

/** Extension points for modifiers that live outside the curse and relic catalogues. */
export interface WaveHooks {
  /** Curse instances as they act (e.g. a lowered tier); default = as bound. */
  curses?: (list: CurseInstance[]) => CurseInstance[];
  strikeSeconds?: (curse: CurseInstance, seconds: number) => number;
  /** Intensity of a strike, given the strikes of the wave in start order. */
  strikeScale?: (curse: CurseInstance, start: number, strikes: readonly { curse: CurseInstance; start: number }[]) => number;
  stretch?: (g0: ArchitectureGraph, base: SimulationEvaluation) => Pick<StretchInput, 'preTransforms' | 'postTransforms' | 'extraChaos' | 'curseErrorScale' | 'extraRelics'>;
  costByNode?: (g0: ArchitectureGraph, cost: Record<string, number>, base: SimulationEvaluation) => Record<string, number>;
  capMultiplier?: number;
}

/** The sealed drawing at the round's load: the player's load settings are discarded (as in AD-051). */
export function waveGraph(graph: ArchitectureGraph, rps: number, slo: SloSpec, rules: Ruleset): ArchitectureGraph {
  const g = normalizeGraph(graph);
  const read = rules.load.readRatio;
  const simulation: SimulationSettings = {
    running: false,
    speed: 1,
    traffic: 1,
    readRatio: read,
    rps,
    readRps: (rps * read) / 100,
    writeRps: (rps * (100 - read)) / 100,
    growthFactor: 1,
    targetAvailability: slo.availability,
  };
  return normalizeGraph({ ...g, simulation });
}

export function hottestNode(g: ArchitectureGraph, ev: SimulationEvaluation): { id: string | null; pct: number } {
  let id: string | null = null;
  let pct = -1;
  for (const n of [...g.nodes].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    if (roleOf(n) === 'source') continue;
    const p = Math.round((ev.runtime[n.id]?.utilization ?? 0) * 100);
    if (p > pct) {
      pct = p;
      id = n.id;
    }
  }
  return { id, pct: Math.max(0, pct) };
}

/** Where a targeted curse lands now: its node, or (if deleted) the eligible node under most load, ties by id. */
export function resolveTarget(curse: CurseInstance, ctx: PrereqContext, base: SimulationEvaluation): string | null {
  const sel = curse.def.prereq.targetSel;
  if (!sel) return null;
  const candidates = nodesMatching(sel, ctx, sel.path);
  if (candidates.some((n) => n.id === curse.targetId)) return curse.targetId;
  let best: string | null = null;
  let bestPct = -1;
  for (const n of candidates) {
    const p = Math.round((base.runtime[n.id]?.utilization ?? 0) * 100);
    if (p > bestPct) {
      bestPct = p;
      best = n.id;
    }
  }
  return best;
}

export function strikeStart(seed: number, round: number, curseId: CurseId, rules: Ruleset): number {
  return rules.wave.strikeMinStart + Math.floor(stream(seed, 'strike', round, curseId)() * rules.wave.strikeSpan);
}

export function strikeLength(curse: CurseInstance, rules: Ruleset): number {
  return curse.def.strikeSeconds ? curse.def.strikeSeconds[(curse.tier as Tier) - 1]! : rules.wave.strikeSeconds;
}

interface Timed {
  curse: CurseInstance;
  start: number;
  end: number;
  scale: number;
}

/** 60 simulated seconds at the round's load with every active curse, relic and hook (design §4). */
export function runWave(graph: ArchitectureGraph, state: WaveState, rules: Ruleset, opts: WaveOptions = {}): WaveResult {
  const hooks = opts.hooks ?? {};
  const rps = roundRps(state.round, rules);
  const bound = state.curses.map((c) => curseInstance(c));
  const curses = hooks.curses ? hooks.curses(bound) : bound;
  const slo = effectiveSlo(rules.slo, curses);
  const g0 = waveGraph(graph, rps, slo, rules);
  const base = evaluateSimulation(g0, null);
  const ctx = buildPrereqContext(g0, { round: state.round });
  const relics = new Set(state.relics.map((r) => r.relicId));
  const placed = curses
    .filter((c) => matches(c.def.prereq.anchor, ctx))
    .map((c) => ({ ...c, targetId: c.def.prereq.targetSel ? resolveTarget(c, ctx, base) : null }))
    .filter((c) => !c.def.prereq.targetSel || c.targetId != null);

  const seconds = rules.wave.seconds;
  const strikes = placed
    .filter((c) => c.def.timing === 'strike')
    .map((c) => ({ curse: c, start: strikeStart(state.seed, state.round, c.def.id, rules) }))
    .sort((a, b) => a.start - b.start);
  const timed: Timed[] = strikes.map(({ curse, start }) => {
    const len = hooks.strikeSeconds ? hooks.strikeSeconds(curse, strikeLength(curse, rules)) : strikeLength(curse, rules);
    const scale = hooks.strikeScale ? hooks.strikeScale(curse, start, strikes) : 1;
    return { curse, start, end: Math.min(seconds, start + len), scale };
  });
  const steady = placed.filter((c) => c.def.timing !== 'strike');
  const points = new Set<number>([0, seconds, ...timed.flatMap((t) => [t.start, t.end])]);
  if (steady.some((c) => c.def.timing === 'progressive')) {
    points.add(seconds / 3);
    points.add((2 * seconds) / 3);
  }
  const cuts = [...points].filter((t) => t >= 0 && t <= seconds).sort((a, b) => a - b);
  const extra = hooks.stretch ? hooks.stretch(g0, base) : {};

  const segments: WaveSegment[] = [];
  const segmentCurses: CurseInstance[][] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const t0 = cuts[i]!;
    const t1 = cuts[i + 1]!;
    const third = (t0 < seconds / 3 ? 0 : t0 < (2 * seconds) / 3 ? 1 : 2) as 0 | 1 | 2;
    const active: CurseInstance[] = [
      ...steady.map((c) => ({ ...c, third })),
      ...timed.filter((t) => t.start <= t0 && t0 < t.end).map((t) => ({ ...t.curse, scale: t.curse.scale * t.scale })),
    ];
    const stretch = resolveStretch(g0, { curses: active, relics, ...extra });
    const ev = evaluateSimulation(stretch.graph, stretch.chaos);
    const hot = hottestNode(stretch.graph, ev);
    segmentCurses.push(active);
    segments.push({
      t0,
      t1,
      active: active.map((c) => c.def.id),
      availability: ev.availability,
      p99: ev.p99LatencyMs,
      ingressRps: ev.ingressRps,
      hottestId: hot.id,
      hottestPct: hot.pct,
      ...(ev.staleReadPct > 0 ? { staleReadPct: ev.staleReadPct } : {}),
    });
  }

  let served = 0;
  let failed = 0;
  let breach = 0;
  let stale = 0;
  for (const s of segments) {
    const dt = s.t1 - s.t0;
    stale += (s.staleReadPct ?? 0) * s.ingressRps * dt;
    served += s.ingressRps * dt;
    failed += (1 - s.availability / 100) * s.ingressRps * dt;
    if (s.p99 > slo.p99Ms) breach += dt;
  }
  const flask = relics.has('budget_flask') ? 1.5 : 1;
  const budget = (1 - slo.availability / 100) * served * flask;
  const budgetUsedPct = budget > 0 ? Math.round((failed / budget) * 1000) / 10 : 0;

  let costMap = relicCostByNode(g0, base.costByNode ?? {}, relics);
  if (hooks.costByNode) costMap = hooks.costByNode(g0, costMap, base);
  const costUsd = Math.round(Object.values(costMap).reduce((s, v) => s + v, 0));
  const capUsd = Math.round(roundCapUsd(state.round, state.bonusCapUsd, rules) * curseCapMultiplier(curses) * (hooks.capMultiplier ?? 1));
  const staleReadPct = served > 0 ? Math.round((stale / served) * 100) / 100 : 0;
  const damage = waveDamage(budgetUsedPct, breach, costUsd, capUsd, rules, staleReadPct);
  const clean = budgetUsedPct <= 100 && breach <= rules.wave.p99GraceS && costUsd <= capUsd && staleReadPct <= rules.consistency.staleReadSloPct;
  const peak = segments.reduce<WaveSegment | null>((best, s) => (best == null || s.hottestPct > best.hottestPct ? s : best), null);
  const neck = opts.withBottleneck ? bottleneckExplain(g0, peak, peak ? segmentCurses[segments.indexOf(peak)]! : []) : null;

  return {
    round: state.round,
    rps,
    segments,
    availabilityMin: Math.min(...segments.map((s) => s.availability)),
    p99Max: Math.max(...segments.map((s) => s.p99)),
    budgetUsedPct,
    p99BreachS: breach,
    staleReadPct,
    costUsd,
    capUsd,
    slo,
    outcome: clean ? 'clean' : 'wounded',
    damage,
    efficient: isEfficient(costUsd, capUsd, rules),
    dangerSum: curses.reduce((s, c) => s + c.def.danger * c.tier, 0),
    peakPct: peak?.hottestPct ?? 0,
    peakNodeId: peak?.hottestId ?? null,
    bottleneckLabel: neck?.bottleneckLabel ?? null,
    ...(neck ? { bottleneckId: neck.bottleneckId, peakLabel: neck.peakLabel, peakCurses: neck.peakCurses } : {}),
  };
}

function bottleneckExplain(g0: ArchitectureGraph, peak: WaveSegment | null, active: readonly CurseInstance[]) {
  const head = findHeadroom(g0);
  const peakId = peak?.hottestId ?? null;
  const node = peakId ? g0.nodes.find((n) => n.id === peakId) : undefined;
  const aimed = active.filter((c) => c.targetId === peakId);
  const pushing = aimed.length > 0 ? aimed : active;
  return {
    bottleneckLabel: head?.bottleneckLabel ?? null,
    bottleneckId: head?.bottleneckId ?? null,
    peakLabel: node ? (node.label ?? node.type) : null,
    peakCurses: [...new Set(pushing.map((c) => c.def.id))],
  };
}
