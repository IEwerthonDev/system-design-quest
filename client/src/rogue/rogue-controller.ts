import {
  applyRunCommand,
  boonWaveHooks,
  brokenAnchors,
  CURRENT_RULES_ID,
  dailySeed,
  getBoon,
  getCurse,
  getRuleset,
  initialRun,
  normalizeGraph,
  ROGUE_START_GRAPH,
  roundCapUsd,
  roundRps,
  runWave,
  runWaveTimeline,
  sealableGraph,
  waveMomentAt,
  type WaveTimelineEntry,
  type ArchitectureGraph,
  type ComponentType,
  type CurseId,
  type RejectionCode,
  type RelicId,
  type RoundRecord,
  type RunCommand,
  type RunEvent,
  type RunLog,
  type RunState,
  type RunStatus,
  type Ruleset,
  type WaveResult,
} from '@sdq/shared';
import { track, type TrackFn } from '../analytics/track';
import type { GameMode, RogueTestState } from '../test-hook';
import { clearStoredRun, loadStoredRun, saveStoredRun, type StoredRun, type WaveSpeed } from './rogue-storage';

/** How a run opens: the daily seed of a UTC day, a free seed, or whatever run is saved. */
export type RogueStart = { kind: 'daily'; date: string } | { kind: 'free'; seed: number } | { kind: 'resume' };

export type RogueResult = { ok: true; events: RunEvent[] } | { ok: false; code: RejectionCode; detail?: string };

export interface RogueChange {
  state: RunState;
  events: RunEvent[];
  /** What changed the state: a command kind, or `start` / `resume` when the controller is created. */
  cause: RunCommand['kind'] | 'start' | 'resume';
}

export interface RogueControllerOptions {
  start: RogueStart;
  /** Must be `rogue`: the interview mode (and every other mode) has no path into a run (AD-037, AD-066). */
  mode: GameMode;
  storage?: Storage;
  trackFn?: TrackFn;
  /** Writes `window.__GAME_STATE__.rogue` on every change (default true). */
  testHook?: boolean;
  /** Called once when the run ends (victory, cash-out or broken): the end screen and the ranking hang here. */
  onEnded?: (state: RunState, log: RunLog) => void;
}

export interface RogueController {
  readonly rules: Ruleset;
  /** True when the run came back from storage instead of starting fresh. */
  readonly resumed: boolean;
  state(): RunState;
  status(): RunStatus;
  log(): RunLog;
  /** Drawing to build from: the saved draft, else the last sealed drawing, else the start drawing. */
  workingGraph(): ArchitectureGraph;
  /** Keeps the drawing in progress so a reload brings it back. */
  saveDraft(graph: ArchitectureGraph): void;
  /** Load and cost ceiling of the wave about to be fought (before curse multipliers). */
  nextWave(): { round: number; rps: number; capUsd: number };
  /** The wave as it would go with this drawing, right now (same engine and seed as `startWave`). */
  forecast(graph: ArchitectureGraph): WaveResult | null;
  lastRound(): RoundRecord | null;
  isLocked(type: ComponentType): boolean;
  /** The curse whose Juramento this drawing would break, or null. */
  anchorBroken(graph: ArchitectureGraph): CurseId | null;
  /** "Iniciar onda": seals the drawing at second 0; the wave then runs live until `finishWave`. */
  startWave(graph: ArchitectureGraph): RogueResult;
  /** Game second the live wave has reached (0 outside a wave). */
  waveClock(): number;
  /** Moves the live wave's clock (never back); persisted so a reload resumes there. */
  setWaveClock(t: number): void;
  /** Speed the player picked for the waves of this run. */
  speed(): WaveSpeed;
  setSpeed(speed: WaveSpeed): void;
  /** The drawings of the wave being played, in order (null outside a wave). */
  timeline(): WaveTimelineEntry[] | null;
  /** True when this drawing differs from the one in effect in a way the simulation sees (positions and names do not count). */
  changesWave(graph: ArchitectureGraph): boolean;
  /** A fix during the wave, at game second `at` (default: the clock); a second change in the same second replaces the first in the log. */
  editWave(graph: ArchitectureGraph, at?: number): RogueResult;
  /** Fixes still allowed in this wave. */
  editsLeft(): number;
  /** The wave reached its last second: the reducer settles it. */
  finishWave(): RogueResult;
  /** The live board at second t with this drawing (curses that act then, profile load): what the canvas paints. */
  liveMoment(graph: ArchitectureGraph, t: number): ReturnType<typeof waveMomentAt> | null;
  choose(index: number): RogueResult;
  reroll(): RogueResult;
  cashout(): RogueResult;
  bless(index: number | null): RogueResult;
  useRelic(relicId: RelicId, curseId?: CurseId): RogueResult;
  subscribe(listener: (change: RogueChange) => void): () => void;
  /** Like `onEnded`, for code that gets the controller after it was created. Fires at once if already ended. */
  onEnded(listener: (state: RunState, log: RunLog) => void): () => void;
  /** Forgets the saved run (the state in memory stays until the controller is dropped). */
  abandon(): void;
}

export class RogueModeError extends Error {}

/** The start drawing with room between cards on the canvas (the domain only cares about the topology). */
function spacedStart(): ArchitectureGraph {
  return { ...ROGUE_START_GRAPH, nodes: ROGUE_START_GRAPH.nodes.map((n) => ({ ...n, position: { ...n.position, x: n.position.x * 1.6 } })) };
}

/** What the simulation sees of a drawing: types, replicas, configs and links (not positions, names or notes). */
export function structuralKey(graph: ArchitectureGraph): string {
  let g: ArchitectureGraph;
  try {
    g = normalizeGraph(graph);
  } catch {
    return 'invalid';
  }
  const nodes = g.nodes.map((n) => [n.id, n.type, n.replicas ?? 1, n.config ?? null]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const edges = g.edges.map((e) => [e.from, e.to, e.direction, e.intent ?? null]).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return JSON.stringify([nodes, edges]);
}

/** The saved run, replayed: what the board shows on "Continuar corrida". */
export function savedRunSummary(storage?: Storage): { seed: number; mode: 'daily' | 'free'; dailyDate: string | null; round: number; ended: boolean } | null {
  const stored = loadStoredRun(storage);
  const state = stored ? replay(stored) : null;
  if (!state) return null;
  return { seed: state.seed, mode: state.mode, dailyDate: state.dailyDate, round: state.round, ended: state.status === 'ended' };
}

function replay(stored: StoredRun): RunState | null {
  const rules = getRuleset(stored.rules);
  if (!rules) return null;
  let state = initialRun(stored.seed, rules, stored.mode, stored.dailyDate);
  for (const cmd of stored.commands) {
    const step = applyRunCommand(state, cmd);
    if (!step.ok) return null;
    state = step.state;
  }
  return state;
}

export function rogueTestState(state: RunState): RogueTestState {
  const last = state.rounds[state.rounds.length - 1];
  return {
    seed: state.seed,
    mode: state.mode,
    round: state.round,
    status: state.status,
    integrity: state.integrity.value,
    integrityMax: state.integrity.max,
    spoils: state.spoils,
    curses: state.curses.map((c) => ({ id: c.curseId, tier: c.tier, target: c.targetNodeId })),
    relics: state.relics.map((r) => r.relicId),
    unlocked: [...state.unlocked],
    offer: state.offer ? state.offer.cards.map((c) => c.curseId) : null,
    boons: state.boons.map((b) => ({ id: b.boonId, until: b.until, charges: b.charges })),
    boonOffer: state.boonOffer ? state.boonOffer.cards.map((c) => c.boonId) : null,
    result: state.result,
    finalScore: state.finalScore,
    lastWave: last ? { round: last.round, outcome: last.wave.outcome, damage: last.damage, points: last.points } : null,
  };
}

/** Design §8 / §13.13: no personal data and no free seed, only its kind. */
function emitTelemetry(emit: TrackFn, before: RunState, after: RunState, events: RunEvent[]): void {
  for (const ev of events) {
    switch (ev.type) {
      case 'WaveResolved':
        emit('rogue_wave', { round: ev.round, outcome: ev.outcome, damage: ev.damage, curses: before.curses.length, nodes: after.lastGraph?.nodes.length ?? 0 });
        break;
      case 'OfferPresented':
        if (after.offer) {
          emit(before.status === 'crossroads' ? 'rogue_reroll' : 'rogue_offer', {
            round: ev.round,
            ...(before.status === 'crossroads' ? {} : { ids: ev.cards.map((c) => c.curseId).join(','), previewWounded: after.offer.cards.filter((c) => c.preview.outcome === 'wounded').length }),
          });
        }
        break;
      case 'CurseBound': {
        const index = before.offer?.cards.findIndex((c) => c.curseId === ev.curseId) ?? -1;
        const card = before.offer?.cards[index];
        emit('rogue_choice', { round: before.round, id: ev.curseId, index, danger: card?.danger ?? 0, reward: card?.reward.kind ?? '' });
        break;
      }
      case 'CashedOut':
        emit('rogue_cashout', { round: ev.round, score: ev.score });
        break;
      case 'BoonOffered':
        emit('rogue_boon_offer', { round: ev.round, ids: ev.ids.join(','), guaranteed: ev.guaranteed ? 1 : 0, wounded: after.rounds.at(-1)?.wave.outcome === 'wounded' ? 1 : 0 });
        break;
      case 'BoonGranted': {
        const index = before.boonOffer?.cards.findIndex((c) => c.boonId === ev.boonId) ?? -1;
        const card = before.boonOffer?.cards[index];
        emit('rogue_boon_pick', { round: before.round, id: ev.boonId, index, rarity: getBoon(ev.boonId)?.rarity ?? '', saved: Math.round((card?.saved ?? 0) / 5) * 5 });
        break;
      }
      case 'BoonSkipped':
        emit('rogue_boon_skip', { round: ev.round });
        break;
      case 'BoonConsumed':
        emit('rogue_boon_consumed', { id: ev.boonId, round: ev.round });
        break;
      default:
        break;
    }
  }
  if (after.status === 'ended' && before.status !== 'ended') {
    emit('rogue_end', { result: after.result ?? '', round: after.round, score: after.finalScore ?? 0 });
  }
}

/**
 * The Ultimato application service on the client: holds the command log, runs the shared reducer and
 * tells the UI what changed. Screens never touch the reducer; they call these commands.
 */
export function createRogueController(options: RogueControllerOptions): RogueController {
  if (options.mode !== 'rogue') throw new RogueModeError(`Ultimato needs mode 'rogue', got '${options.mode}'`);
  const emit = options.trackFn ?? track;
  const storage = options.storage;
  const stored = loadStoredRun(storage);
  const start = options.start;

  let resumed = false;
  let state: RunState | null = null;
  let commands: RunCommand[] = [];
  let draft: ArchitectureGraph | null = null;
  let clock = 0;
  let speed: WaveSpeed = 'normal';
  /** State before the last command, when that command is a fix (same-second fixes replace it in the log). */
  let beforeLastEdit: RunState | null = null;
  const canResume = (s: StoredRun): boolean => {
    if (start.kind === 'resume') return true;
    if (start.kind === 'daily') return s.mode === 'daily' && s.dailyDate === start.date;
    return s.seed === start.seed;
  };
  if (stored && canResume(stored)) {
    const replayed = replay(stored);
    if (replayed && (replayed.status !== 'ended' || start.kind === 'resume')) {
      state = replayed;
      commands = [...stored.commands];
      draft = stored.draft;
      clock = replayed.status === 'wave' ? Math.min(stored.clock ?? 0, getRuleset(replayed.rules)!.wave.seconds) : 0;
      speed = stored.speed ?? 'normal';
      resumed = true;
    }
  }
  if (!state) {
    if (start.kind === 'resume') throw new RogueModeError('No saved Ultimato run');
    const rules = getRuleset(CURRENT_RULES_ID)!;
    state = start.kind === 'daily' ? initialRun(dailySeed(start.date), rules, 'daily', start.date) : initialRun(start.seed, rules, 'free');
  }
  const rules = getRuleset(state.rules)!;
  const listeners = new Set<(change: RogueChange) => void>();
  const endListeners = new Set<(state: RunState, log: RunLog) => void>();
  if (options.onEnded) endListeners.add(options.onEnded);
  let abandoned = false;

  const persist = (): void => {
    if (abandoned || !state) return;
    saveStoredRun({ v: 1, rules: state.rules, seed: state.seed, mode: state.mode, dailyDate: state.dailyDate, commands, draft, clock, speed }, storage);
  };
  const publish = (change: RogueChange): void => {
    if (options.testHook !== false && typeof window !== 'undefined' && window.__GAME_STATE__) {
      window.__GAME_STATE__.rogue = rogueTestState(change.state);
    }
    for (const listener of [...listeners]) listener(change);
  };

  persist();
  if (!resumed) emit('rogue_start', { seedKind: state.mode, rules: state.rules });
  publish({ state, events: [], cause: resumed ? 'resume' : 'start' });

  const changesWave = (graph: ArchitectureGraph): boolean => {
    const s = state!;
    if (!s.live) return false;
    return structuralKey(graph) !== structuralKey(s.live.timeline[s.live.timeline.length - 1]!.graph);
  };

  const makeLog = (): RunLog => ({
    v: 1,
    rules: state!.rules,
    seed: state!.seed,
    mode: state!.mode,
    ...(state!.dailyDate ? { dailyDate: state!.dailyDate } : {}),
    commands: [...commands],
  });

  const run = (cmd: RunCommand): RogueResult => {
    const last = commands[commands.length - 1];
    const replacing = cmd.kind === 'edit' && last?.kind === 'edit' && last.at === cmd.at && beforeLastEdit !== null;
    const before = replacing ? beforeLastEdit! : state!;
    const step = applyRunCommand(before, cmd);
    if (!step.ok) return { ok: false, code: step.code, detail: step.detail };
    state = step.state;
    commands = replacing ? [...commands.slice(0, -1), cmd] : [...commands, cmd];
    beforeLastEdit = cmd.kind === 'edit' ? before : null;
    if (cmd.kind === 'seal') {
      draft = null;
      clock = 0;
    }
    if (cmd.kind === 'finish') clock = 0;
    persist();
    emitTelemetry(emit, before, state, step.events);
    publish({ state, events: step.events, cause: cmd.kind });
    if (state.status === 'ended' && before.status !== 'ended') {
      const log = makeLog();
      for (const listener of [...endListeners]) listener(state, log);
    }
    return { ok: true, events: step.events };
  };

  return {
    rules,
    resumed,
    state: () => state!,
    status: () => state!.status,
    log: () => makeLog(),
    workingGraph: () => normalizeGraph(draft ?? state!.lastGraph ?? spacedStart()),
    saveDraft(graph) {
      if (state!.status === 'ended') return;
      draft = graph;
      persist();
    },
    nextWave: () => ({ round: state!.round, rps: roundRps(state!.round, rules), capUsd: Math.round(roundCapUsd(state!.round, state!.bonusCapUsd, rules)) }),
    forecast(graph) {
      const s = state!;
      if (s.status === 'ended') return null;
      const checked = sealableGraph(graph, rules);
      if (!checked.ok || checked.graph.nodes.length === 0) return null;
      try {
        const opts = { hooks: boonWaveHooks(s.boons, s.round, rules) };
        const ws = { seed: s.seed, round: s.round, curses: s.curses, relics: s.relics, bonusCapUsd: s.bonusCapUsd };
        if (s.status === 'wave' && s.live) {
          const timeline = s.live.timeline;
          const at = Math.min(rules.wave.seconds - 1, Math.max(timeline[timeline.length - 1]!.at, Math.floor(clock)));
          const projected = changesWave(checked.graph) ? [...timeline.filter((e) => e.at < at), { at, graph: checked.graph }] : timeline;
          return runWaveTimeline(projected, ws, rules, opts);
        }
        return runWave(checked.graph, ws, rules, opts);
      } catch {
        return null;
      }
    },
    lastRound: () => state!.rounds[state!.rounds.length - 1] ?? null,
    isLocked: (type) => !state!.unlocked.includes(type),
    anchorBroken(graph) {
      const checked = sealableGraph(graph, rules);
      if (!checked.ok) return null;
      return brokenAnchors(checked.graph, state!.curses)[0] ?? null;
    },
    waveClock: () => (state!.status === 'wave' ? clock : 0),
    setWaveClock(t) {
      if (state!.status !== 'wave') return;
      const next = Math.min(rules.wave.seconds, Math.max(clock, t));
      const persistNow = Math.floor(next) !== Math.floor(clock);
      clock = next;
      if (persistNow) persist();
    },
    speed: () => speed,
    setSpeed(next) {
      speed = next;
      persist();
    },
    timeline: () => (state!.live ? state!.live.timeline.map((e) => ({ ...e })) : null),
    changesWave: (graph) => changesWave(graph),
    editWave(graph, at) {
      const s = state!;
      if (s.status !== 'wave' || !s.live) return { ok: false, code: 'NOT_IN_WAVE' };
      const second = Math.min(rules.wave.seconds - 1, Math.floor(at ?? clock));
      return run({ kind: 'edit', at: Math.max(second, s.live.timeline[s.live.timeline.length - 1]!.at), graph: normalizeGraph({ ...graph, simulation: { ...(graph.simulation ?? { running: false, speed: 1, traffic: 1, readRatio: 80 }), running: false } }) });
    },
    editsLeft() {
      const s = state!;
      return s.live ? Math.max(0, rules.live.maxEditsPerWave - (s.live.timeline.length - 1)) : rules.live.maxEditsPerWave;
    },
    finishWave: () => run({ kind: 'finish' }),
    liveMoment(graph, t) {
      const s = state!;
      if (s.status !== 'wave') return null;
      const checked = sealableGraph(graph, rules);
      if (!checked.ok || checked.graph.nodes.length === 0) return null;
      try {
        return waveMomentAt([{ at: 0, graph: checked.graph }], { seed: s.seed, round: s.round, curses: s.curses, relics: s.relics, bonusCapUsd: s.bonusCapUsd }, rules, Math.min(rules.wave.seconds - 1, Math.max(0, t)), {
          hooks: boonWaveHooks(s.boons, s.round, rules),
        });
      } catch {
        return null;
      }
    },
    startWave: (graph) => run({ kind: 'seal', graph: normalizeGraph({ ...graph, simulation: { ...(graph.simulation ?? { running: false, speed: 1, traffic: 1, readRatio: 80 }), running: false } }) }),
    choose(index) {
      const offer = state!.offer;
      return run({ kind: 'choose', index, offered: offer ? offer.cards.map((c) => c.curseId) : [] });
    },
    reroll: () => run({ kind: 'reroll' }),
    cashout: () => run({ kind: 'cashout' }),
    bless(index) {
      const offer = state!.boonOffer;
      return run({ kind: 'bless', index, offered: offer ? offer.cards.map((c) => c.boonId) : [] });
    },
    useRelic: (relicId, curseId) => run({ kind: 'useRelic', relicId, ...(curseId ? { curseId } : {}) }),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onEnded(listener) {
      if (state!.status === 'ended') listener(state!, makeLog());
      endListeners.add(listener);
      return () => endListeners.delete(listener);
    },
    abandon() {
      abandoned = true;
      clearStoredRun(storage);
    },
  };
}

/** Name of a curse in the UI locale (catalogue text lives in the shared domain). */
export function curseName(id: CurseId, locale: 'pt-BR' | 'en'): string {
  const def = getCurse(id);
  return def ? (locale === 'en' ? def.nameEn : def.namePt) : id;
}
