import {
  evaluateMission,
  MissionContext,
  normalizeGraph,
  type ArchitectureGraph,
  type Locale,
  type Mission,
  type MissionEvaluation,
} from '@sdq/shared';
import { getGameState } from '../test-hook';

/** Timer seam: tests drive the debounce and the idle nudge by hand. */
export interface MissionClock {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const windowClock: MissionClock = {
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (h) => window.clearTimeout(h as number),
};

export interface MissionSnapshot {
  evaluation: MissionEvaluation;
  /** Bottleneck at the mission load, for the {bottleneck} placeholder and "Mostrar no canvas". */
  bottleneck: { id: string | null; label: string | null };
}

export interface MissionChange {
  /** Steps done for the first time in this attempt (the celebration plays only for these). */
  newlyDone: string[];
  /** Objective and every step met for the first time in this attempt ("Pronto para Submeter"). */
  objectiveNewlyDone: boolean;
  /** The current step moved to another step (or to none). */
  currentChanged: boolean;
}

export interface MissionTrackerOptions {
  mission: Mission;
  getGraph(): ArchitectureGraph;
  getLocale(): Locale;
  clock?: MissionClock;
  /** MISSOES-V2 §2.3: every drawing change re-checks the steps after 250 ms. */
  debounceMs?: number;
  onUpdate(snapshot: MissionSnapshot, change: MissionChange): void;
}

export interface MissionTracker {
  /** Re-check after the debounce. */
  schedule(): void;
  /** Re-check now. */
  flush(): void;
  snapshot(): MissionSnapshot;
  destroy(): void;
}

export const MISSION_DEBOUNCE_MS = 250;

/** Keeps the mission's steps, objective and bonuses in step with the drawing (M-12). */
export function createMissionTracker(options: MissionTrackerOptions): MissionTracker {
  const clock = options.clock ?? windowClock;
  const debounceMs = options.debounceMs ?? MISSION_DEBOUNCE_MS;
  const celebrated = new Set<string>();
  let objectiveCelebrated = false;
  let handle: unknown = null;
  let current: MissionSnapshot | null = null;

  const compute = (): MissionSnapshot => {
    const graph = options.getGraph();
    const evaluation = evaluateMission(options.mission, graph, options.getLocale());
    let bottleneck: MissionSnapshot['bottleneck'] = { id: null, label: null };
    if (graph.nodes.length > 0) {
      const headroom = new MissionContext(options.mission, normalizeGraph(graph)).scenario().headroom();
      bottleneck = { id: headroom?.bottleneckId ?? null, label: headroom?.bottleneckLabel ?? null };
    }
    return { evaluation, bottleneck };
  };

  const publish = (snap: MissionSnapshot): void => {
    const ev = snap.evaluation;
    const prev = getGameState().mission;
    getGameState().mission = {
      id: options.mission.id,
      currentStepId: ev.currentStepId,
      done: ev.steps.filter((s) => s.done).map((s) => s.id),
      objectiveDone: ev.objectiveDone,
      bonuses: ev.bonuses.filter((b) => b.done).map((b) => b.id),
      hintLevel: prev?.id === options.mission.id && prev.currentStepId === ev.currentStepId ? prev.hintLevel : 0,
      nudge: prev?.id === options.mission.id && prev.currentStepId === ev.currentStepId ? prev.nudge : false,
    };
  };

  let destroyed = false;

  const flush = (first = false): void => {
    if (destroyed) return;
    if (handle != null) {
      clock.clearTimeout(handle);
      handle = null;
    }
    const before = current;
    const snap = compute();
    current = snap;
    const newlyDone: string[] = [];
    for (const s of snap.evaluation.steps) {
      if (!s.done || celebrated.has(s.id)) continue;
      celebrated.add(s.id);
      if (!first) newlyDone.push(s.id);
    }
    let objectiveNewlyDone = false;
    if (snap.evaluation.objectiveDone && snap.evaluation.currentStepId === null && !objectiveCelebrated) {
      objectiveCelebrated = true;
      objectiveNewlyDone = !first;
    }
    publish(snap);
    options.onUpdate(snap, {
      newlyDone,
      objectiveNewlyDone,
      currentChanged: !before || before.evaluation.currentStepId !== snap.evaluation.currentStepId,
    });
  };

  flush(true);

  return {
    schedule() {
      if (destroyed) return;
      if (handle != null) clock.clearTimeout(handle);
      handle = clock.setTimeout(() => {
        handle = null;
        /* the page (or a test's DOM) can be gone by the time the debounce fires */
        if (destroyed || typeof window === 'undefined') return;
        flush();
      }, debounceMs);
    },
    flush: () => flush(),
    snapshot: () => current ?? compute(),
    destroy() {
      destroyed = true;
      if (handle != null) clock.clearTimeout(handle);
      handle = null;
      if (getGameState().mission?.id === options.mission.id) getGameState().mission = null;
    },
  };
}
