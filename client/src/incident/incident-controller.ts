import {
  acknowledgeIncident,
  createScenario,
  endIncident,
  gradeIncident,
  recordAction,
  startIncident,
  stepIncident,
  type ArchitectureGraph,
  type ChaosEventId,
  type IncidentGradeReport,
  type IncidentState,
  type SloTargets,
} from '@sdq/shared';

/** Game clock: production drives it with setInterval, tests call `advance(n)` (AC7). */
export interface IncidentClock {
  start(onTick: () => void, intervalMs: number): void;
  stop(): void;
}

export function intervalClock(): IncidentClock {
  let id: number | null = null;
  return {
    start(onTick, intervalMs) {
      if (id != null) window.clearInterval(id);
      id = window.setInterval(onTick, intervalMs);
    },
    stop() {
      if (id != null) window.clearInterval(id);
      id = null;
    },
  };
}

export interface ManualClock extends IncidentClock {
  advance(ticks: number): void;
  running(): boolean;
}

export function manualClock(): ManualClock {
  let cb: (() => void) | null = null;
  return {
    start(onTick) {
      cb = onTick;
    },
    stop() {
      cb = null;
    },
    advance(ticks) {
      for (let i = 0; i < ticks && cb; i++) cb();
    },
    running: () => cb != null,
  };
}

export interface IncidentControllerOptions {
  clock: IncidentClock;
  getGraph(): ArchitectureGraph;
  getSlo(): SloTargets;
  /** Ticks per real second (Speed). */
  getSpeed?(): number;
  onUpdate(state: IncidentState): void;
  /** Chaos becomes active at onset (and clears at the end): one source of chaos (AD-037). */
  onChaos(eventId: ChaosEventId | null, targetNodeId: string | null): void;
  onEnd(state: IncidentState, grade: IncidentGradeReport): void;
}

export interface IncidentController {
  start(opts: { seed: number; eventId?: ChaosEventId }): IncidentState;
  /** Called with the previous and the new graph after every canvas change. */
  graphChanged(prev: ArchitectureGraph, next: ArchitectureGraph): void;
  acknowledge(): void;
  end(): void;
  pause(): void;
  resume(): void;
  isPaused(): boolean;
  state(): IncidentState | null;
  isActive(): boolean;
  setSpeed(speed: number): void;
  dispose(): void;
}

export function createIncidentController(opts: IncidentControllerOptions): IncidentController {
  let state: IncidentState | null = null;
  let paused = false;
  let chaosOn = false;
  const interval = () => 1000 / Math.max(1, Math.min(5, opts.getSpeed?.() ?? 1));

  const finish = (): void => {
    opts.clock.stop();
    if (chaosOn) {
      chaosOn = false;
      opts.onChaos(null, null);
    }
    if (state) opts.onEnd(state, gradeIncident(state));
  };

  const tick = (): void => {
    if (!state || paused || state.status === 'ended') return;
    state = stepIncident(state, opts.getGraph(), 1);
    if (!chaosOn && state.t >= state.scenario.onsetAt && state.status !== 'ended') {
      chaosOn = true;
      opts.onChaos(state.scenario.eventId, state.scenario.targetNodeId);
    }
    opts.onUpdate(state);
    if (state.status === 'ended') finish();
  };

  return {
    start({ seed, eventId }) {
      const scenario = createScenario(opts.getGraph(), { seed, eventId, slo: opts.getSlo() });
      state = startIncident(scenario);
      paused = false;
      chaosOn = false;
      opts.clock.start(tick, interval());
      opts.onUpdate(state);
      return state;
    },
    graphChanged(prev, next) {
      if (!state || state.status === 'ended') return;
      const updated = recordAction(state, prev, next);
      if (updated !== state) {
        state = updated;
        opts.onUpdate(state);
      }
    },
    acknowledge() {
      if (!state) return;
      state = acknowledgeIncident(state);
      opts.onUpdate(state);
    },
    end() {
      if (!state || state.status === 'ended') return;
      state = endIncident(state);
      opts.onUpdate(state);
      finish();
    },
    pause() {
      paused = true;
    },
    resume() {
      paused = false;
    },
    isPaused: () => paused,
    state: () => state,
    isActive: () => state != null && state.status !== 'ended',
    setSpeed() {
      if (state && state.status !== 'ended') opts.clock.start(tick, interval());
    },
    dispose() {
      opts.clock.stop();
      if (chaosOn) opts.onChaos(null, null);
      chaosOn = false;
      state = null;
    },
  };
}
