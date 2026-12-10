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
  type ResolvedStretch,
  type SloSpec,
  type StretchInput,
} from './effects';
import { buildPrereqContext, matches, nodesMatching, type PrereqContext } from './prereq';
import type { RelicId } from './relics';
import { loadAt, roundCapUsd, roundRps, type Ruleset } from './rules';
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
  /** Load multiplier of the wave profile in this stretch (1 = the round's RPS). */
  load?: number;
  /** Which drawing of the live wave was in effect (0 = the one sealed at the start). */
  rev?: number;
  /** Monthly cost of that drawing. */
  costUsd?: number;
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

/** Ruleset v3 predates the gateway's own circuit breaker (AD-139): in the Ultimatum only the relic and the boon act. */
function withoutGatewayBreaker(g: ArchitectureGraph): ArchitectureGraph {
  return {
    ...g,
    nodes: g.nodes.map((n) => {
      if (n.config?.kind !== 'api_gateway' || n.config.circuitBreaker === undefined) return n;
      const config = { ...n.config };
      delete config.circuitBreaker;
      return { ...n, config };
    }),
  };
}

/** The sealed drawing at the round's load: the player's load settings are discarded (as in AD-051). */
export function waveGraph(graph: ArchitectureGraph, rps: number, slo: SloSpec, rules: Ruleset): ArchitectureGraph {
  const g = withoutGatewayBreaker(normalizeGraph(graph));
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

/** One drawing of a live wave: in effect from game second `at` until the next entry (or the end). */
export interface WaveTimelineEntry {
  at: number;
  graph: ArchitectureGraph;
}

interface Prepared {
  at: number;
  until: number;
  graph: ArchitectureGraph;
  g0: ArchitectureGraph;
  base: SimulationEvaluation;
  steady: CurseInstance[];
  timed: Timed[];
  extra: ReturnType<NonNullable<WaveHooks['stretch']>> | Record<string, never>;
  costUsd: number;
  loaded: Map<number, ArchitectureGraph>;
  /** Stretches already simulated, by what changes them (load, third for progressive curses, strikes acting). */
  simulated: Map<string, { stretch: ResolvedStretch; evaluation: SimulationEvaluation }>;
  progressive: boolean;
}

interface WaveContext {
  rps: number;
  slo: SloSpec;
  curses: CurseInstance[];
  relics: Set<RelicId>;
  seconds: number;
  entries: Prepared[];
  rules: Ruleset;
}

function prepareWave(timeline: readonly WaveTimelineEntry[], state: WaveState, rules: Ruleset, hooks: WaveHooks): WaveContext {
  if (timeline.length === 0) throw new Error('A wave needs a drawing');
  const rps = roundRps(state.round, rules);
  const bound = state.curses.map((c) => curseInstance(c));
  const curses = hooks.curses ? hooks.curses(bound) : bound;
  const slo = effectiveSlo(rules.slo, curses);
  const relics = new Set(state.relics.map((r) => r.relicId));
  const seconds = rules.wave.seconds;
  const entries = timeline.map((entry, k): Prepared => {
    const g0 = waveGraph(entry.graph, rps, slo, rules);
    const base = evaluateSimulation(g0, null);
    const ctx = buildPrereqContext(g0, { round: state.round });
    const placed = curses
      .filter((c) => matches(c.def.prereq.anchor, ctx))
      .map((c) => ({ ...c, targetId: c.def.prereq.targetSel ? resolveTarget(c, ctx, base) : null }))
      .filter((c) => !c.def.prereq.targetSel || c.targetId != null);
    const strikes = placed
      .filter((c) => c.def.timing === 'strike')
      .map((c) => ({ curse: c, start: strikeStart(state.seed, state.round, c.def.id, rules) }))
      .sort((a, b) => a.start - b.start);
    const timed: Timed[] = strikes.map(({ curse, start }) => {
      const len = hooks.strikeSeconds ? hooks.strikeSeconds(curse, strikeLength(curse, rules)) : strikeLength(curse, rules);
      const scale = hooks.strikeScale ? hooks.strikeScale(curse, start, strikes) : 1;
      return { curse, start, end: Math.min(seconds, start + len), scale };
    });
    let costMap = relicCostByNode(g0, base.costByNode ?? {}, relics);
    if (hooks.costByNode) costMap = hooks.costByNode(g0, costMap, base);
    return {
      at: k === 0 ? 0 : entry.at,
      until: timeline[k + 1]?.at ?? seconds,
      graph: entry.graph,
      g0,
      base,
      steady: placed.filter((c) => c.def.timing !== 'strike'),
      timed,
      extra: hooks.stretch ? hooks.stretch(g0, base) : {},
      costUsd: Object.values(costMap).reduce((sum, v) => sum + v, 0),
      loaded: new Map([[1, g0]]),
      simulated: new Map(),
      progressive: placed.some((c) => c.def.timing === 'progressive'),
    };
  });
  return { rps, slo, curses, relics, seconds, entries, rules };
}

function entryAt(ctx: WaveContext, t: number): number {
  let k = 0;
  for (let i = 1; i < ctx.entries.length; i++) if (ctx.entries[i]!.at <= t) k = i;
  return k;
}

/** The drawing in effect at game second t, with the curses that act then and the load of the profile. */
function stretchAt(ctx: WaveContext, k: number, t: number) {
  const e = ctx.entries[k]!;
  const third = (t < ctx.seconds / 3 ? 0 : t < (2 * ctx.seconds) / 3 ? 1 : 2) as 0 | 1 | 2;
  const striking = e.timed.filter((x) => x.start <= t && t < x.end);
  const active: CurseInstance[] = [
    ...e.steady.map((c) => ({ ...c, third })),
    ...striking.map((x) => ({ ...x.curse, scale: x.curse.scale * x.scale })),
  ];
  const mul = loadAt(t, ctx.rules);
  // Only the load, the third (read by progressive curses alone) and the strikes acting change a stretch:
  // the wave returns to ×1 three times, and those stretches are the same simulation.
  const key = `${mul}|${e.progressive ? third : '-'}|${striking.map((x) => e.timed.indexOf(x)).join(',')}`;
  let sim = e.simulated.get(key);
  if (!sim) {
    let g = e.loaded.get(mul);
    if (!g) {
      g = waveGraph(e.graph, Math.round(ctx.rps * mul), ctx.slo, ctx.rules);
      e.loaded.set(mul, g);
    }
    const stretch = resolveStretch(g, { curses: active, relics: ctx.relics, ...e.extra });
    sim = { stretch, evaluation: evaluateSimulation(stretch.graph, stretch.chaos) };
    e.simulated.set(key, sim);
  }
  return { active, mul, ...sim };
}

/** 60 simulated seconds at the round's load with every active curse, relic and hook (design §4). */
export function runWave(graph: ArchitectureGraph, state: WaveState, rules: Ruleset, opts: WaveOptions = {}): WaveResult {
  return runWaveTimeline([{ at: 0, graph }], state, rules, opts);
}

/**
 * Live wave (onda ao vivo): each stretch is simulated with the drawing in effect at its start, so a fix made at
 * second t changes every stretch after t. Cost is the time-weighted average of the drawings (each one billed for
 * the seconds it stood). One entry = the sealed drawing for the whole wave.
 */
export function runWaveTimeline(timeline: readonly WaveTimelineEntry[], state: WaveState, rules: Ruleset, opts: WaveOptions = {}): WaveResult {
  const hooks = opts.hooks ?? {};
  const ctx = prepareWave(timeline, state, rules, hooks);
  const { seconds, slo, entries, relics } = ctx;
  const points = new Set<number>([0, seconds]);
  for (const step of rules.wave.profile) points.add(step.from).add(step.to);
  for (const e of entries) {
    points.add(e.at);
    for (const t of e.timed) for (const x of [t.start, t.end]) if (x > e.at && x < e.until) points.add(x);
    if (e.steady.some((c) => c.def.timing === 'progressive')) for (const x of [seconds / 3, (2 * seconds) / 3]) if (x > e.at && x < e.until) points.add(x);
  }
  const cuts = [...points].filter((t) => t >= 0 && t <= seconds).sort((a, b) => a - b);

  const segments: WaveSegment[] = [];
  const segmentCurses: CurseInstance[][] = [];
  const segmentEntry: number[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const t0 = cuts[i]!;
    const t1 = cuts[i + 1]!;
    const k = entryAt(ctx, t0);
    const { active, mul, stretch, evaluation: ev } = stretchAt(ctx, k, t0);
    const hot = hottestNode(stretch.graph, ev);
    segmentCurses.push(active);
    segmentEntry.push(k);
    segments.push({
      t0,
      t1,
      active: active.map((c) => c.def.id),
      availability: ev.availability,
      p99: ev.p99LatencyMs,
      ingressRps: ev.ingressRps,
      hottestId: hot.id,
      hottestPct: hot.pct,
      load: mul,
      rev: k,
      costUsd: Math.round(entries[k]!.costUsd),
      ...(ev.staleReadPct > 0 ? { staleReadPct: ev.staleReadPct } : {}),
    });
  }

  const totals = accumulate(segments, seconds, slo);
  const flask = relics.has('budget_flask') ? 1.5 : 1;
  const budget = (1 - slo.availability / 100) * totals.served * flask;
  const budgetUsedPct = budget > 0 ? Math.round((totals.failed / budget) * 1000) / 10 : 0;
  const costUsd = Math.round(entries.reduce((sum, e) => sum + e.costUsd * (e.until - e.at), 0) / seconds);
  const capUsd = Math.round(roundCapUsd(state.round, state.bonusCapUsd, rules) * curseCapMultiplier(ctx.curses) * (hooks.capMultiplier ?? 1));
  const staleReadPct = totals.served > 0 ? Math.round((totals.stale / totals.served) * 100) / 100 : 0;
  const breach = totals.breach;
  const damage = waveDamage(budgetUsedPct, breach, costUsd, capUsd, rules, staleReadPct);
  const clean = budgetUsedPct <= 100 && breach <= rules.wave.p99GraceS && costUsd <= capUsd && staleReadPct <= rules.consistency.staleReadSloPct;
  const peak = segments.reduce<WaveSegment | null>((best, s) => (best == null || s.hottestPct > best.hottestPct ? s : best), null);
  const peakIndex = peak ? segments.indexOf(peak) : -1;
  const neck = opts.withBottleneck ? bottleneckExplain(entries[entries.length - 1]!.g0, peak ? entries[segmentEntry[peakIndex]!]!.g0 : null, peak, peak ? segmentCurses[peakIndex]! : []) : null;

  return {
    round: state.round,
    rps: ctx.rps,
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
    dangerSum: ctx.curses.reduce((s, c) => s + c.def.danger * c.tier, 0),
    peakPct: peak?.hottestPct ?? 0,
    peakNodeId: peak?.hottestId ?? null,
    bottleneckLabel: neck?.bottleneckLabel ?? null,
    ...(neck ? { bottleneckId: neck.bottleneckId, peakLabel: neck.peakLabel, peakCurses: neck.peakCurses } : {}),
  };
}

function accumulate(segments: readonly WaveSegment[], until: number, slo: SloSpec) {
  let served = 0;
  let failed = 0;
  let breach = 0;
  let stale = 0;
  let cost = 0;
  for (const s of segments) {
    const dt = Math.max(0, Math.min(s.t1, until) - s.t0);
    if (dt <= 0) continue;
    stale += (s.staleReadPct ?? 0) * s.ingressRps * dt;
    served += s.ingressRps * dt;
    failed += (1 - s.availability / 100) * s.ingressRps * dt;
    cost += (s.costUsd ?? 0) * dt;
    if (s.p99 > slo.p99Ms) breach += dt;
  }
  return { served, failed, breach, stale, cost };
}

/** What a live wave has done up to game second t: the part of the whole wave's error budget burned, seconds over the p99, damage so far (cost is settled at the end). */
export interface WaveSoFar {
  t: number;
  budgetUsedPct: number;
  p99BreachS: number;
  /** Time-weighted cost of the drawings so far, per month. */
  costUsd: number;
  damage: number;
}

export function waveSoFar(wave: WaveResult, t: number, rules: Ruleset, budgetFlask = false): WaveSoFar {
  const all = accumulate(wave.segments, rules.wave.seconds, wave.slo);
  const now = accumulate(wave.segments, t, wave.slo);
  const budget = (1 - wave.slo.availability / 100) * all.served * (budgetFlask ? 1.5 : 1);
  const budgetUsedPct = budget > 0 ? Math.round((now.failed / budget) * 1000) / 10 : 0;
  const staleReadPct = all.served > 0 ? now.stale / all.served : 0;
  const damage = waveDamage(budgetUsedPct, now.breach, 0, wave.capUsd, rules, staleReadPct);
  return { t, budgetUsedPct, p99BreachS: now.breach, costUsd: t > 0 ? Math.round(now.cost / Math.min(t, rules.wave.seconds)) : 0, damage: damage.total };
}

/** The live board at game second t: the drawing in effect with the curses acting then, as the canvas should paint it. */
export function waveMomentAt(timeline: readonly WaveTimelineEntry[], state: WaveState, rules: Ruleset, t: number, opts: Pick<WaveOptions, 'hooks'> = {}): { graph: ArchitectureGraph; evaluation: SimulationEvaluation; active: CurseId[]; load: number; hottestId: string | null; hottestPct: number } {
  const ctx = prepareWave(timeline, state, rules, opts.hooks ?? {});
  const k = entryAt(ctx, t);
  const { active, mul, stretch, evaluation } = stretchAt(ctx, k, t);
  const hot = hottestNode(stretch.graph, evaluation);
  return { graph: stretch.graph, evaluation, active: active.map((c) => c.def.id), load: mul, hottestId: hot.id, hottestPct: hot.pct };
}

function bottleneckExplain(g0: ArchitectureGraph, peakGraph: ArchitectureGraph | null, peak: WaveSegment | null, active: readonly CurseInstance[]) {
  const head = findHeadroom(g0);
  const peakId = peak?.hottestId ?? null;
  const node = peakId ? (peakGraph ?? g0).nodes.find((n) => n.id === peakId) : undefined;
  const aimed = active.filter((c) => c.targetId === peakId);
  const pushing = aimed.length > 0 ? aimed : active;
  return {
    bottleneckLabel: head?.bottleneckLabel ?? null,
    bottleneckId: head?.bottleneckId ?? null,
    peakLabel: node ? (node.label ?? node.type) : null,
    peakCurses: [...new Set(pushing.map((c) => c.def.id))],
  };
}
