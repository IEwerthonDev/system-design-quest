import type { ArchitectureGraph } from '../schema/architecture-graph';
import { roleOf } from '../simulation/traffic-flow';
import { boonWaveHooks, postmortemTarget, type ActiveBoon, type BoonIntensity } from './boon-effects';
import { BOONS, countsAsTimed, type BoonDef, type BoonFamily, type BoonId } from './boons';
import { assess, eligibleCurses, lockedTypesForFindings, previewNextWave, type Assessment, type OfferState } from './offer';
import { buildPrereqContext, matches, type RunPredState } from './prereq';
import type { Ruleset } from './rules';
import { stream, weightedSampleWithoutReplacement } from './rng';
import type { WaveResult } from './wave';

export interface BoonOfferState extends OfferState {
  boons: readonly ActiveBoon[];
  boonOffersMade: number;
  boonHistory: readonly { ids: BoonId[]; chosen: BoonId | null }[];
  lastOutcome: 'clean' | 'wounded';
}

export interface BoonForecast {
  outcome: 'clean' | 'wounded';
  damage: number;
  budgetUsedPct: number;
  p99BreachS: number;
  peakPct: number;
  hottest: { nodeId: string; label: string } | null;
}

export interface BoonCard {
  boonId: BoonId;
  intensity: BoonIntensity;
  target: string | null;
  targetLabel: string | null;
  /** Next wave without and with the boon; null for boons that do not change the wave. */
  preview: { before: BoonForecast; after: BoonForecast } | null;
  /** Damage the boon avoids in the forecast (wave boons). */
  saved: number;
}

export interface BoonOffer {
  round: number;
  guaranteed: boolean;
  cards: BoonCard[];
}

export interface BoonRoll {
  eligible: boolean;
  guaranteed: boolean;
  chance: number;
  roll: number;
  offered: boolean;
}

const RARITY_W_BOON: Record<BoonDef['rarity'], readonly [number, number, number, number]> = {
  common: [100, 90, 80, 70],
  rare: [30, 50, 60, 60],
  legendary: [0, 10, 20, 30],
};

const MAX_WAVE_PREVIEWS = 6;

/** Whether the end of this round shows a boon (design §13.2 items 1–5): same seed and log, same rounds, on client and server. */
export function rollBoon(state: Pick<BoonOfferState, 'seed' | 'round' | 'boonOffersMade' | 'lastOutcome'>, rules: Ruleset): BoonRoll {
  const chance = rules.boons.chancePct + (state.lastOutcome === 'wounded' ? rules.boons.woundedBonusPct : 0);
  const roll = Math.floor(stream(state.seed, 'boon', state.round)() * 100);
  const eligible = rules.boons.rounds.includes(state.round) && state.boonOffersMade < rules.boons.maxOffers;
  const guaranteed = eligible && state.round >= rules.boons.guaranteeRound && state.boonOffersMade === 0;
  return { eligible, guaranteed, chance, roll, offered: eligible && (guaranteed || roll < chance) };
}

function forecast(w: WaveResult, g: ArchitectureGraph): BoonForecast {
  const node = w.peakNodeId ? g.nodes.find((n) => n.id === w.peakNodeId) : undefined;
  return {
    outcome: w.outcome,
    damage: w.damage.total,
    budgetUsedPct: w.budgetUsedPct,
    p99BreachS: w.p99BreachS,
    peakPct: w.peakPct,
    hottest: node ? { nodeId: node.id, label: node.label || node.type } : null,
  };
}

/** A wave boon is useful when the forecast with it has less damage, a peak 3 pp lower, 5 pp less budget or fewer seconds above the p99. */
export function waveGain(before: BoonForecast, after: BoonForecast): boolean {
  return (
    after.damage < before.damage ||
    before.peakPct - after.peakPct >= 3 ||
    Math.round(before.budgetUsedPct) - Math.round(after.budgetUsedPct) >= 5 ||
    after.p99BreachS < before.p99BreachS
  );
}

function touchedNodes(def: BoonDef, g: ArchitectureGraph, target: string | null): string[] {
  switch (def.id) {
    case 'coffee':
    case 'autoscaling':
      return g.nodes.filter((n) => roleOf(n) === 'compute').map((n) => n.id);
    case 'pre_scale':
      return g.nodes.filter((n) => !['store', 'source', 'sink'].includes(roleOf(n))).map((n) => n.id);
    case 'backpressure':
      return g.nodes.filter((n) => n.type === 'worker').map((n) => n.id);
    case 'right_index':
      return g.nodes.filter((n) => n.type === 'sql_db').map((n) => n.id);
    case 'warm_cache':
      return g.nodes.filter((n) => n.type === 'cache_redis' || n.type === 'sql_db').map((n) => n.id);
    case 'staff_oncall':
      return target ? [target] : [];
    default:
      return [];
  }
}

function boostedFamilies(a: Assessment): Set<BoonFamily> {
  const out = new Set<BoonFamily>();
  for (const f of a.findings) {
    const node = a.g0.nodes.find((n) => f.nodeIds.includes(n.id));
    if (f.code === 'BOTTLENECK' && node && roleOf(node) === 'compute') ['capacity', 'team'].forEach((x) => out.add(x as BoonFamily));
    if (f.code === 'SPOF') ['capacity', 'team'].forEach((x) => out.add(x as BoonFamily));
    if ((f.code === 'BOTTLENECK' && node && roleOf(node) === 'store') || f.code === 'MISSING_CACHE' || f.code === 'HOT_PARTITION') out.add('data');
    if (f.code === 'NO_LB' || f.code === 'QUEUE_BACKLOG') out.add('traffic');
    if (f.code === 'OVERPROVISION') out.add('economy');
    if (f.severity === 'blocker') out.add('vision');
  }
  return out;
}

export interface Scored {
  def: BoonDef;
  weight: number;
  card: BoonCard;
}

function durationOf(def: BoonDef, round: number): { from: number; until: number | null; charges: number | null } {
  const from = round + 1;
  if (def.duration.kind === 'waves') return { from, until: round + def.duration.n, charges: def.charges ?? null };
  if (def.duration.kind === 'run') return { from, until: null, charges: null };
  if (def.duration.kind === 'nextOffer') return { from, until: null, charges: 1 };
  return { from, until: round, charges: null };
}

/** The boon a card would add, as it would act. */
export function activeBoonFor(card: BoonCard, def: BoonDef, round: number): ActiveBoon {
  return { boonId: card.boonId, ...durationOf(def, round), intensity: card.intensity, target: card.target };
}

/** The run state the boon predicates read (§13.4). */
export function runPredState(state: BoonOfferState, a: Assessment, rules: Ruleset): RunPredState {
  return {
    curses: state.curses,
    relics: state.relics.map((r) => r.relicId),
    integrity: state.integrity,
    lockedForFinding: lockedTypesForFindings(a, state.unlocked),
    nextOfferMaxDanger: eligibleCurses({ ...state, frozen: false }, a, rules).reduce((m, c) => Math.max(m, c.def.danger * c.tier), 0),
  };
}

/** The Bênção hand (design §13.5–13.6): coherent with the sealed drawing, never useless, held to the strength cap. */
export function generateBoonOffer(graph: ArchitectureGraph, state: BoonOfferState, rules: Ruleset): BoonOffer | null {
  const roll = rollBoon(state, rules);
  if (!roll.offered) return null;
  const useful = usefulBoons(graph, state, rules);
  if (useful.length === 0) return null;
  const hand = drawBoonHand(useful, state);
  return { round: state.round, guaranteed: roll.guaranteed && roll.roll >= roll.chance, cards: hand.map((h) => h.card) };
}

/** Every boon the drawing and the run allow that would make a difference, with its weight and card (before the draw). */
export function usefulBoons(graph: ArchitectureGraph, state: BoonOfferState, rules: Ruleset): Scored[] {
  const r = state.round;
  const a = assess(graph, state, rules);
  const run = runPredState(state, a, rules);
  const ctx = buildPrereqContext(a.g0, { round: r, purseUse: state.lastPurseUse, unlocked: state.unlocked, readRatio: rules.load.readRatio, run });
  const stillActive = state.boons.filter((b) => b.until == null || b.until > r);
  const timedFree = rules.boons.maxTimed - stillActive.filter((b) => countsAsTimed(BOONS.find((d) => d.id === b.boonId)!)).length;
  const hooks = boonWaveHooks(stillActive, r + 1, rules);
  const baseWave = previewNextWave(graph, state, rules, null, hooks);
  const before = forecast(baseWave, a.g0);
  const families = boostedFamilies(a);
  const last = state.boonHistory[state.boonHistory.length - 1];
  const band = Math.max(0, rules.boons.rounds.indexOf(r));

  const candidates = BOONS.filter(
    (b) =>
      b.minRound <= r + 1 &&
      !stillActive.some((x) => x.boonId === b.id) &&
      (!countsAsTimed(b) || timedFree > 0) &&
      matches(b.prereq, ctx),
  ).map((def) => {
    const target = def.id === 'staff_oncall' ? before.hottest?.nodeId ?? null : def.id === 'postmortem' ? postmortemTarget(state.curses) : def.id === 'accepted_answer' ? run.lockedForFinding[0] ?? null : null;
    let w = RARITY_W_BOON[def.rarity][band]!;
    const touchesHot = before.hottest != null && touchedNodes(def, a.g0, target).includes(before.hottest.nodeId);
    if (touchesHot || def.counters?.some((id) => state.curses.some((c) => c.curseId === id))) w *= 1.5;
    if (families.has(def.family)) w *= 1.25;
    if (last && last.ids.includes(def.id) && last.chosen !== def.id) w *= 0.25;
    return { def, target, weight: Math.round(w) };
  });

  const wavePreviewed = new Set(
    candidates
      .filter((c) => c.def.useful === 'wave' && c.weight > 0)
      .sort((x, y) => y.weight - x.weight || BOONS.indexOf(x.def) - BOONS.indexOf(y.def))
      .slice(0, MAX_WAVE_PREVIEWS)
      .map((c) => c.def.id),
  );

  const useful: Scored[] = [];
  for (const c of candidates) {
    if (c.weight <= 0) continue;
    const targetLabel = c.target ? (a.g0.nodes.find((n) => n.id === c.target)?.label ?? c.target) : null;
    const base: BoonCard = { boonId: c.def.id, intensity: 100, target: c.target, targetLabel, preview: null, saved: 0 };
    if (c.def.useful === 'wave') {
      if (!wavePreviewed.has(c.def.id)) continue;
      const card = measure(graph, state, rules, c.def, base, stillActive, before, a.g0);
      if (card) useful.push({ def: c.def, weight: c.weight, card });
      continue;
    }
    if (isUseful(c.def, state, before, graph, stillActive, rules)) useful.push({ def: c.def, weight: c.weight, card: base });
  }
  return useful;
}

function isUseful(def: BoonDef, state: BoonOfferState, before: BoonForecast, graph: ArchitectureGraph, active: ActiveBoon[], rules: Ruleset): boolean {
  switch (def.useful) {
    case 'risk':
      return before.outcome === 'wounded' || state.integrity.value <= 50;
    case 'forecast':
      return before.outcome === 'wounded' || before.peakPct >= (def.id === 'rubber_duck' ? 80 : 70);
    case 'delayed':
      return before.outcome === 'wounded' || before.peakPct >= 70;
    case 'purse':
      if (def.id !== 'cloud_credits') return true;
      return nextCostShare(graph, state, active, rules) >= 0.9;
    default:
      return true;
  }
}

function nextCostShare(graph: ArchitectureGraph, state: BoonOfferState, active: ActiveBoon[], rules: Ruleset): number {
  const w = previewNextWave(graph, state, rules, null, boonWaveHooks(active, state.round + 1, rules));
  return w.capUsd > 0 ? w.costUsd / w.capUsd : 0;
}

function measure(
  graph: ArchitectureGraph,
  state: BoonOfferState,
  rules: Ruleset,
  def: BoonDef,
  card: BoonCard,
  active: ActiveBoon[],
  before: BoonForecast,
  g0: ArchitectureGraph,
): BoonCard | null {
  const levels: BoonIntensity[] = def.governed ? [100, 75, 50] : [100];
  const cap = def.governed?.multiNode ? rules.boons.capMultiNode : rules.boons.capPerNode;
  for (const intensity of levels) {
    const trial: BoonCard = { ...card, intensity };
    const w = previewNextWave(graph, state, rules, null, boonWaveHooks([...active, activeBoonFor(trial, def, state.round)], state.round + 1, rules));
    const after = forecast(w, g0);
    if (def.governed && after.peakPct > 0 && before.peakPct * 100 > Math.round(cap * 100) * after.peakPct) continue;
    if (!waveGain(before, after)) return null;
    return { ...trial, preview: { before, after }, saved: Math.max(0, before.damage - after.damage) };
  }
  return null;
}

function handOk(hand: Scored[]): boolean {
  return hand.filter((h) => h.def.rarity === 'legendary').length <= 1 && new Set(hand.map((h) => h.def.family)).size === hand.length;
}

/** Up to 3 cards of distinct families and at most one legendary; when 20 draws fail, the hand shrinks instead of repeating a family. */
function drawBoonHand(useful: Scored[], state: BoonOfferState): Scored[] {
  const rng = stream(state.seed, 'boon-offer', state.round);
  const size = Math.min(3, useful.length);
  let hand: Scored[] = [];
  for (let attempt = 0; attempt < 20; attempt++) {
    hand = weightedSampleWithoutReplacement(useful, useful.map((u) => u.weight), size, rng);
    if (handOk(hand)) return hand;
  }
  const out: Scored[] = [];
  for (const h of hand) {
    if (out.some((o) => o.def.family === h.def.family)) continue;
    if (h.def.rarity === 'legendary' && out.some((o) => o.def.rarity === 'legendary')) continue;
    out.push(h);
  }
  return out;
}
