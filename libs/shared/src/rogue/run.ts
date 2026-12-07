import type { ArchitectureGraph } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { normalizeGraph } from '../schema/normalize-graph';
import { activeBoonFor, generateBoonOffer, type BoonOffer, type BoonOfferState } from './boon-offer';
import { boonActsOn, boonWaveHooks, type ActiveBoon } from './boon-effects';
import { getBoon, type BoonId } from './boons';
import { getCurse, type CurseId, type Tier } from './curses';
import type { ActiveCurse } from './effects';
import { generateOffer, type HandRecord, type Offer, type OfferState, type Reward } from './offer';
import { buildPrereqContext, matches } from './prereq';
import { getRelic, type RelicId } from './relics';
import { getRuleset, isCrossroadsRound, type Ruleset, type RulesetId } from './rules';
import { finalScore, roundPoints, type RunResult } from './score';
import { runWaveTimeline, type OwnedRelic, type WaveTimelineEntry, type WaveResult } from './wave';

export type RunMode = 'daily' | 'free';
export type RunStatus = 'building' | 'wave' | 'crossroads' | 'blessing' | 'ended';

export interface RoundRecord {
  round: number;
  wave: WaveResult;
  points: number;
  damage: number;
}

export interface RunState {
  v: 1;
  rules: RulesetId;
  seed: number;
  mode: RunMode;
  dailyDate: string | null;
  status: RunStatus;
  round: number;
  integrity: { value: number; max: number };
  bonusCapUsd: number;
  unlocked: ComponentType[];
  curses: ActiveCurse[];
  relics: OwnedRelic[];
  offer: Offer | null;
  offerHistory: HandRecord[];
  rerollsUsedThisCycle: number;
  spoils: number;
  rounds: RoundRecord[];
  lastGraph: ArchitectureGraph | null;
  result: RunResult | null;
  finalScore: number | null;
  boonOffer: BoonOffer | null;
  boons: ActiveBoon[];
  boonHistory: { ids: BoonId[]; chosen: BoonId | null }[];
  boonOffersMade: number;
  /** Sexta sem deploy: the next crossroads leaves danger × tier ≥ 4 out. */
  frozenNextOffer: boolean;
  /** The wave being played (status `wave`): the drawing sealed at second 0 and every fix made during it. */
  live: { timeline: WaveTimelineEntry[] } | null;
}

export type RunCommand =
  | { kind: 'seal'; graph: ArchitectureGraph }
  | { kind: 'edit'; at: number; graph: ArchitectureGraph }
  | { kind: 'finish' }
  | { kind: 'choose'; index: number; offered: CurseId[] }
  | { kind: 'reroll' }
  | { kind: 'cashout' }
  | { kind: 'useRelic'; relicId: RelicId; curseId?: CurseId }
  | { kind: 'bless'; index: number | null; offered: BoonId[] };

export type RunEvent =
  | { type: 'RunStarted'; seed: number; mode: RunMode; rules: RulesetId }
  | { type: 'WaveStarted'; round: number; nodes: number }
  | { type: 'WaveEdited'; round: number; at: number; nodes: number }
  | { type: 'RoundSealed'; round: number; nodes: number; costUsd: number; edits: number }
  | { type: 'WaveResolved'; round: number; outcome: 'clean' | 'wounded'; damage: number; points: number; bottleneck: string | null }
  | { type: 'IntegrityChanged'; from: number; to: number }
  | { type: 'CurseExpired'; curseId: CurseId }
  | { type: 'OfferPresented'; round: number; cards: { curseId: CurseId; tier: Tier; danger: number }[] }
  | { type: 'CurseBound'; curseId: CurseId; tier: Tier; target: string | null }
  | { type: 'RewardGranted'; reward: Reward }
  | { type: 'RelicGained'; relicId: RelicId }
  | { type: 'RelicUsed'; relicId: RelicId; curseId?: CurseId }
  | { type: 'CashedOut'; round: number; score: number }
  | { type: 'RunBroken'; round: number; score: number }
  | { type: 'RunCompleted'; score: number }
  | { type: 'BoonOffered'; round: number; ids: BoonId[]; guaranteed: boolean }
  | { type: 'BoonGranted'; boonId: BoonId; intensity: number; target: string | null }
  | { type: 'BoonSkipped'; round: number; points: number }
  | { type: 'BoonConsumed'; boonId: BoonId; round: number }
  | { type: 'BoonExpired'; boonId: BoonId };

export type RejectionCode =
  | 'RUN_ENDED'
  | 'NOT_AT_CROSSROADS'
  | 'NOT_AT_BLESSING'
  | 'BOON_MISMATCH'
  | 'NOT_BUILDING'
  | 'NOT_IN_WAVE'
  | 'EDIT_OUT_OF_WAVE'
  | 'EDIT_OUT_OF_ORDER'
  | 'TOO_MANY_EDITS'
  | 'LOCKED_COMPONENT'
  | 'VENDOR_FROZEN'
  | 'BOUND_ANCHOR_BROKEN'
  | 'OFFER_MISMATCH'
  | 'INVALID_INDEX'
  | 'INVALID_GRAPH'
  | 'GRAPH_TOO_LARGE'
  | 'NO_REROLL'
  | 'NO_RELIC'
  | 'UNKNOWN_COMMAND';

export type RunStep = { ok: true; state: RunState; events: RunEvent[] } | { ok: false; code: RejectionCode; detail?: string };

/** Cliente → Load Balancer → App Server ×2 → SQL. */
export const ROGUE_START_GRAPH: ArchitectureGraph = normalizeGraph({
    nodes: [
      { id: 'client', type: 'client_web', label: 'Cliente', position: { x: 0, y: 0 } },
      { id: 'lb', type: 'load_balancer', label: 'Load Balancer', position: { x: 200, y: 0 } },
      {
        id: 'app',
        type: 'app_server',
        label: 'App Server',
        replicas: 3,
        position: { x: 400, y: 0 },
        config: { kind: 'compute', stateless: true, vcpu: 2, maxRpsPerReplica: 1000 },
      },
      {
        id: 'sql',
        type: 'sql_db',
        label: 'SQL',
        position: { x: 600, y: 0 },
        config: { kind: 'sql_db', shardCount: 1, partitioningStrategy: 'hash', keySkew: 0, accessPattern: 'read_write', topologyRole: 'primary', replicationFactor: 2, consistency: 'strong' },
      },
    ],
    edges: [
      { id: 'e-client-lb', from: 'client', to: 'lb', direction: 'forward' },
      { id: 'e-lb-app', from: 'lb', to: 'app', direction: 'forward' },
      { id: 'e-app-sql', from: 'app', to: 'sql', direction: 'forward' },
    ],
    simulation: { running: false, speed: 1, traffic: 1, readRatio: 80 },
});

function rulesOf(state: RunState): Ruleset {
  const rules = getRuleset(state.rules);
  if (!rules) throw new Error(`Unknown ruleset ${state.rules}`);
  return rules;
}

export function initialRun(seed: number, rules: Ruleset, mode: RunMode = 'free', dailyDate: string | null = null): RunState {
  return {
    v: 1,
    rules: rules.id,
    seed: seed >>> 0,
    mode,
    dailyDate: mode === 'daily' ? dailyDate : null,
    status: 'building',
    round: 1,
    integrity: { value: rules.integrity.max, max: rules.integrity.max },
    bonusCapUsd: 0,
    unlocked: [...rules.startUnlocked],
    curses: [],
    relics: [],
    offer: null,
    offerHistory: [],
    rerollsUsedThisCycle: 0,
    spoils: 0,
    rounds: [],
    lastGraph: null,
    result: null,
    finalScore: null,
    boonOffer: null,
    boons: [],
    boonHistory: [],
    boonOffersMade: 0,
    frozenNextOffer: false,
    live: null,
  };
}

export function startRun(seed: number, rules: Ruleset, mode: RunMode = 'free', dailyDate: string | null = null): { state: RunState; events: RunEvent[] } {
  const state = initialRun(seed, rules, mode, dailyDate);
  return { state, events: [{ type: 'RunStarted', seed: state.seed, mode, rules: rules.id }] };
}

function reject(code: RejectionCode, detail?: string): RunStep {
  return { ok: false, code, detail };
}

/** A sealed drawing the reducer accepts: shape, limits and the engine's normal form. */
export function sealableGraph(graph: unknown, rules: Ruleset): { ok: true; graph: ArchitectureGraph } | { ok: false; code: RejectionCode } {
  if (!graph || typeof graph !== 'object') return { ok: false, code: 'INVALID_GRAPH' };
  const g = graph as ArchitectureGraph;
  if (!Array.isArray(g.nodes) || !Array.isArray(g.edges)) return { ok: false, code: 'INVALID_GRAPH' };
  if (g.nodes.length > rules.limits.maxNodes || g.edges.length > rules.limits.maxEdges) return { ok: false, code: 'GRAPH_TOO_LARGE' };
  for (const n of g.nodes) {
    if (!n || typeof n !== 'object' || typeof n.id !== 'string' || typeof n.type !== 'string') return { ok: false, code: 'INVALID_GRAPH' };
  }
  const ids = new Set(g.nodes.map((n) => n.id));
  if (ids.size !== g.nodes.length) return { ok: false, code: 'INVALID_GRAPH' };
  for (const e of g.edges) {
    if (!e || typeof e !== 'object' || typeof e.from !== 'string' || typeof e.to !== 'string' || !ids.has(e.from) || !ids.has(e.to)) return { ok: false, code: 'INVALID_GRAPH' };
  }
  try {
    return { ok: true, graph: normalizeGraph({ nodes: g.nodes, edges: g.edges, simulation: g.simulation ?? { running: false, speed: 1, traffic: 1, readRatio: 80 } }) };
  } catch {
    return { ok: false, code: 'INVALID_GRAPH' };
  }
}

export function offerStateOf(state: RunState): OfferState {
  const last = state.rounds[state.rounds.length - 1]?.wave;
  return {
    seed: state.seed,
    round: state.round,
    curses: state.curses,
    relics: state.relics,
    bonusCapUsd: state.bonusCapUsd,
    integrity: state.integrity,
    unlocked: state.unlocked,
    offerHistory: state.offerHistory,
    lastPurseUse: last && last.capUsd > 0 ? last.costUsd / last.capUsd : 0,
    frozen: state.frozenNextOffer,
    rerolls: state.offer?.rerolls ?? 0,
  };
}

export function boonStateOf(state: RunState): BoonOfferState {
  const last = state.rounds[state.rounds.length - 1]?.wave;
  return {
    ...offerStateOf(state),
    boons: state.boons,
    boonOffersMade: state.boonOffersMade,
    boonHistory: state.boonHistory,
    lastOutcome: last?.outcome ?? 'clean',
  };
}

function crossroadsOffer(graph: ArchitectureGraph, state: RunState, rules: Ruleset, rerolls: number): Offer {
  return generateOffer(graph, { ...offerStateOf(state), rerolls }, rules, { hooks: boonWaveHooks(state.boons, state.round + 1, rules) });
}

/** Curses whose anchor the drawing no longer satisfies (Juramento). */
export function brokenAnchors(graph: ArchitectureGraph, curses: readonly ActiveCurse[]): CurseId[] {
  if (curses.length === 0) return [];
  const ctx = buildPrereqContext(graph);
  return curses.filter((c) => !matches(getCurse(c.curseId)!.prereq.anchor, ctx)).map((c) => c.curseId);
}

/** A drawing the run accepts now: shape, unlocked runes, Fornecedor exclusivo and Juramento. */
function acceptGraph(state: RunState, graphInput: unknown, rules: Ruleset): { ok: true; graph: ArchitectureGraph } | { ok: false; step: RunStep } {
  const checked = sealableGraph(graphInput, rules);
  if (!checked.ok) return { ok: false, step: reject(checked.code) };
  const graph = checked.graph;
  const locked = graph.nodes.find((n) => !state.unlocked.includes(n.type));
  if (locked) return { ok: false, step: reject('LOCKED_COMPONENT', locked.type) };
  if (state.curses.some((c) => c.curseId === 'vendor_freeze') && state.lastGraph) {
    const known = new Set(state.lastGraph.nodes.map((n) => n.type));
    const fresh = graph.nodes.find((n) => !known.has(n.type));
    if (fresh) return { ok: false, step: reject('VENDOR_FROZEN', fresh.type) };
  }
  const broken = brokenAnchors(graph, state.curses);
  if (broken.length > 0) return { ok: false, step: reject('BOUND_ANCHOR_BROKEN', broken[0]) };
  return { ok: true, graph };
}

/** "Iniciar onda": the drawing is sealed at second 0 and the wave starts; nothing is decided until `finish`. */
function seal(state: RunState, graphInput: unknown, rules: Ruleset): RunStep {
  if (state.status !== 'building') return reject('NOT_BUILDING');
  const accepted = acceptGraph(state, graphInput, rules);
  if (!accepted.ok) return accepted.step;
  return {
    ok: true,
    state: { ...state, status: 'wave', live: { timeline: [{ at: 0, graph: accepted.graph }] } },
    events: [{ type: 'WaveStarted', round: state.round, nodes: accepted.graph.nodes.length }],
  };
}

/** A fix during the wave, at a whole game second: from then on the wave runs on this drawing. Same second = replaces. */
function edit(state: RunState, cmd: Extract<RunCommand, { kind: 'edit' }>, rules: Ruleset): RunStep {
  if (state.status !== 'wave' || !state.live) return reject('NOT_IN_WAVE');
  const at = cmd.at;
  if (typeof at !== 'number' || !Number.isInteger(at) || at < 0 || at >= rules.wave.seconds) return reject('EDIT_OUT_OF_WAVE');
  const timeline = state.live.timeline;
  const last = timeline[timeline.length - 1]!;
  if (at < last.at) return reject('EDIT_OUT_OF_ORDER');
  const replace = at === last.at;
  if (!replace && timeline.length - 1 >= rules.live.maxEditsPerWave) return reject('TOO_MANY_EDITS');
  const accepted = acceptGraph(state, cmd.graph, rules);
  if (!accepted.ok) return accepted.step;
  const entry: WaveTimelineEntry = { at, graph: accepted.graph };
  return {
    ok: true,
    state: { ...state, live: { timeline: replace ? [...timeline.slice(0, -1), entry] : [...timeline, entry] } },
    events: [{ type: 'WaveEdited', round: state.round, at, nodes: accepted.graph.nodes.length }],
  };
}

/** The wave reached its last second: Integridade, Espólio and what comes next are settled from the whole timeline. */
function finish(state: RunState, rules: Ruleset): RunStep {
  if (state.status !== 'wave' || !state.live) return reject('NOT_IN_WAVE');
  const timeline = state.live.timeline;
  const graph = timeline[timeline.length - 1]!.graph;
  const round = state.round;
  const wave = runWaveTimeline(timeline, { seed: state.seed, round, curses: state.curses, relics: state.relics, bonusCapUsd: state.bonusCapUsd }, rules, {
    withBottleneck: true,
    hooks: boonWaveHooks(state.boons, round, rules),
  });
  const rollback = wave.outcome === 'wounded' ? state.boons.find((b) => b.boonId === 'rollback' && boonActsOn(b, round) && (b.charges ?? 0) > 0) : undefined;
  const damage = Math.max(0, wave.damage.total - (rollback ? 25 : 0));
  const points = roundPoints(round, wave.dangerSum, wave.outcome, wave.efficient, rules);
  const from = state.integrity.value;
  const to = wave.outcome === 'clean' ? Math.min(state.integrity.max, from + rules.integrity.cleanRegen) : Math.max(0, from - damage);
  const events: RunEvent[] = [
    { type: 'RoundSealed', round, nodes: graph.nodes.length, costUsd: wave.costUsd, edits: timeline.length - 1 },
    { type: 'WaveResolved', round, outcome: wave.outcome, damage, points, bottleneck: wave.bottleneckLabel },
  ];
  if (rollback) events.push({ type: 'BoonConsumed', boonId: 'rollback', round });
  if (to !== from) events.push({ type: 'IntegrityChanged', from, to });
  const boonsLeft = state.boons.filter((b) => b !== rollback && !(b.until != null && b.until <= round));
  for (const b of state.boons) if (b !== rollback && b.until != null && b.until <= round) events.push({ type: 'BoonExpired', boonId: b.boonId });
  const expired = state.curses.filter((c) => {
    const def = getCurse(c.curseId)!;
    return def.expiresAfterRounds != null && round >= c.since + def.expiresAfterRounds;
  });
  for (const c of expired) events.push({ type: 'CurseExpired', curseId: c.curseId });

  let next: RunState = {
    ...state,
    status: 'building',
    live: null,
    integrity: { ...state.integrity, value: to },
    curses: state.curses.filter((c) => !expired.includes(c)),
    boons: boonsLeft,
    spoils: state.spoils + points,
    rounds: [...state.rounds, { round, wave, points, damage }],
    lastGraph: graph,
  };
  if (to <= 0) {
    const score = finalScore(next.spoils, 'broken', rules);
    events.push({ type: 'RunBroken', round, score });
    return { ok: true, state: { ...next, status: 'ended', result: 'broken', finalScore: score }, events };
  }
  if (round >= rules.rounds) {
    const score = finalScore(next.spoils, 'victory', rules);
    events.push({ type: 'RunCompleted', score });
    return { ok: true, state: { ...next, status: 'ended', result: 'victory', finalScore: score }, events };
  }
  if (isCrossroadsRound(round, rules)) {
    const offer = crossroadsOffer(graph, { ...next, offer: null }, rules, 0);
    const consumed = next.frozenNextOffer ? next.boons.filter((b) => b.boonId === 'friday_freeze') : [];
    for (const b of consumed) events.push({ type: 'BoonConsumed', boonId: b.boonId, round });
    next = { ...next, status: 'crossroads', offer, rerollsUsedThisCycle: 0, frozenNextOffer: false, boons: next.boons.filter((b) => !consumed.includes(b)) };
    events.push({ type: 'OfferPresented', round, cards: offer.cards.map((c) => ({ curseId: c.curseId, tier: c.tier, danger: c.danger })) });
    return { ok: true, state: next, events };
  }
  const boonOffer = generateBoonOffer(graph, boonStateOf(next), rules);
  if (boonOffer) {
    events.push({ type: 'BoonOffered', round, ids: boonOffer.cards.map((c) => c.boonId), guaranteed: boonOffer.guaranteed });
    return { ok: true, state: { ...next, status: 'blessing', boonOffer, boonOffersMade: next.boonOffersMade + 1 }, events };
  }
  return { ok: true, state: { ...next, round: round + 1 }, events };
}

function bless(state: RunState, cmd: Extract<RunCommand, { kind: 'bless' }>, rules: Ruleset): RunStep {
  if (state.status !== 'blessing' || !state.boonOffer) return reject('NOT_AT_BLESSING');
  const cards = state.boonOffer.cards;
  const ids = cards.map((c) => c.boonId);
  if (!sameIds(ids, cmd.offered)) return reject('BOON_MISMATCH');
  const round = state.round;
  const done = (next: RunState, chosen: BoonId | null, events: RunEvent[]): RunStep => ({
    ok: true,
    state: { ...next, boonHistory: [...state.boonHistory, { ids, chosen }], boonOffer: null, status: 'building', round: round + 1 },
    events,
  });
  if (cmd.index === null) {
    const points = rules.boons.skipPointsPerRound * round;
    return done({ ...state, spoils: state.spoils + points }, null, [{ type: 'BoonSkipped', round, points }]);
  }
  if (!Number.isInteger(cmd.index) || cmd.index < 0 || cmd.index >= cards.length) return reject('INVALID_INDEX');
  const card = cards[cmd.index]!;
  const def = getBoon(card.boonId)!;
  const events: RunEvent[] = [{ type: 'BoonGranted', boonId: card.boonId, intensity: card.intensity, target: card.target }];
  if (card.boonId === 'calm_oncall') {
    const value = Math.min(state.integrity.max, state.integrity.value + 15);
    if (value !== state.integrity.value) events.push({ type: 'IntegrityChanged', from: state.integrity.value, to: value });
    return done({ ...state, integrity: { ...state.integrity, value } }, card.boonId, events);
  }
  if (card.boonId === 'accepted_answer') {
    const type = card.target as ComponentType | null;
    return done(type && !state.unlocked.includes(type) ? { ...state, unlocked: [...state.unlocked, type] } : state, card.boonId, events);
  }
  const boon = activeBoonFor(card, def, round);
  return done({ ...state, boons: [...state.boons, boon], frozenNextOffer: state.frozenNextOffer || card.boonId === 'friday_freeze' }, card.boonId, events);
}

function grant(state: RunState, reward: Reward, round: number, events: RunEvent[]): RunState {
  events.push({ type: 'RewardGranted', reward });
  switch (reward.kind) {
    case 'treasure':
      return { ...state, bonusCapUsd: state.bonusCapUsd + reward.usd };
    case 'rune':
      return state.unlocked.includes(reward.type) ? state : { ...state, unlocked: [...state.unlocked, reward.type] };
    case 'restore':
      return { ...state, integrity: { ...state.integrity, value: Math.min(state.integrity.max, state.integrity.value + reward.amount) } };
    case 'relic': {
      const def = getRelic(reward.relicId);
      if (!def || state.relics.some((r) => r.relicId === reward.relicId)) return state;
      events.push({ type: 'RelicGained', relicId: reward.relicId });
      const relics = [...state.relics, { relicId: reward.relicId, since: round, charges: def.charges }];
      if (reward.relicId === 'stone_heart') {
        const max = state.integrity.max + 25;
        return { ...state, relics, integrity: { max, value: Math.min(max, state.integrity.value + 25) } };
      }
      return { ...state, relics };
    }
  }
}

function sameIds(a: readonly string[], b: unknown): boolean {
  return Array.isArray(b) && a.length === b.length && a.every((id, i) => id === b[i]);
}

function choose(state: RunState, cmd: Extract<RunCommand, { kind: 'choose' }>): RunStep {
  if (state.status !== 'crossroads' || !state.offer) return reject('NOT_AT_CROSSROADS');
  const cards = state.offer.cards;
  if (!sameIds(cards.map((c) => c.curseId), cmd.offered)) return reject('OFFER_MISMATCH');
  if (!Number.isInteger(cmd.index) || cmd.index < 0 || cmd.index >= cards.length) return reject('INVALID_INDEX');
  const card = cards[cmd.index]!;
  const events: RunEvent[] = [{ type: 'CurseBound', curseId: card.curseId, tier: card.tier, target: card.targetNodeId }];
  const bound: ActiveCurse = { curseId: card.curseId, tier: card.tier, targetNodeId: card.targetNodeId, since: state.round };
  let next: RunState = {
    ...state,
    curses: [...state.curses.filter((c) => c.curseId !== card.curseId), bound],
    offerHistory: [...state.offerHistory, { ids: cards.map((c) => c.curseId), chosen: card.curseId }],
  };
  next = grant(next, card.reward, state.round, events);
  return { ok: true, state: { ...next, status: 'building', offer: null, rerollsUsedThisCycle: 0, round: state.round + 1 }, events };
}

function reroll(state: RunState, rules: Ruleset): RunStep {
  if (state.status !== 'crossroads' || !state.offer || !state.lastGraph) return reject('NOT_AT_CROSSROADS');
  if (!state.relics.some((r) => r.relicId === 'fate_die') || state.rerollsUsedThisCycle >= 1) return reject('NO_REROLL');
  const refused: HandRecord = { ids: state.offer.cards.map((c) => c.curseId), chosen: null };
  const base: RunState = { ...state, offerHistory: [...state.offerHistory, refused] };
  const offer = crossroadsOffer(state.lastGraph, base, rules, state.offer.rerolls + 1);
  return {
    ok: true,
    state: { ...base, offer, rerollsUsedThisCycle: state.rerollsUsedThisCycle + 1 },
    events: [{ type: 'RelicUsed', relicId: 'fate_die' }, { type: 'OfferPresented', round: state.round, cards: offer.cards.map((c) => ({ curseId: c.curseId, tier: c.tier, danger: c.danger })) }],
  };
}

function cashout(state: RunState, rules: Ruleset): RunStep {
  if (state.status !== 'crossroads') return reject('NOT_AT_CROSSROADS');
  const score = finalScore(state.spoils, 'cashout', rules);
  return { ok: true, state: { ...state, status: 'ended', offer: null, result: 'cashout', finalScore: score }, events: [{ type: 'CashedOut', round: state.round, score }] };
}

function useRelic(state: RunState, cmd: Extract<RunCommand, { kind: 'useRelic' }>): RunStep {
  if (state.status !== 'building') return reject('NOT_BUILDING');
  const owned = state.relics.find((r) => r.relicId === cmd.relicId);
  if (cmd.relicId !== 'veto_seal' || !owned || (owned.charges ?? 0) <= 0) return reject('NO_RELIC');
  if (!state.curses.some((c) => c.curseId === cmd.curseId)) return reject('INVALID_INDEX');
  return {
    ok: true,
    state: {
      ...state,
      curses: state.curses.filter((c) => c.curseId !== cmd.curseId),
      relics: state.relics.map((r) => (r === owned ? { ...r, charges: (r.charges ?? 1) - 1 } : r)),
    },
    events: [{ type: 'RelicUsed', relicId: 'veto_seal', curseId: cmd.curseId }],
  };
}

/** The reducer: the log of commands is the truth, the state is log.reduce(applyRunCommand, initialRun). */
export function applyRunCommand(state: RunState, cmd: RunCommand): RunStep {
  if (state.status === 'ended') return reject('RUN_ENDED');
  const rules = rulesOf(state);
  switch (cmd?.kind) {
    case 'seal':
      return seal(state, cmd.graph, rules);
    case 'edit':
      return edit(state, cmd, rules);
    case 'finish':
      return finish(state, rules);
    case 'choose':
      return choose(state, cmd);
    case 'reroll':
      return reroll(state, rules);
    case 'cashout':
      return cashout(state, rules);
    case 'useRelic':
      return useRelic(state, cmd);
    case 'bless':
      return bless(state, cmd, rules);
    default:
      return reject('UNKNOWN_COMMAND');
  }
}

/** Seals the drawing and plays the whole wave with the given fixes (bots, recorded test runs). Events of both steps, in order. */
export function playWave(state: RunState, graph: ArchitectureGraph, edits: readonly WaveTimelineEntry[] = []): RunStep {
  const started = applyRunCommand(state, { kind: 'seal', graph });
  if (!started.ok) return started;
  let current = started.state;
  const events = [...started.events];
  for (const e of edits) {
    const step = applyRunCommand(current, { kind: 'edit', at: e.at, graph: e.graph });
    if (!step.ok) return step;
    current = step.state;
    events.push(...step.events);
  }
  const done = applyRunCommand(current, { kind: 'finish' });
  if (!done.ok) return done;
  return { ok: true, state: done.state, events: [...events, ...done.events] };
}
