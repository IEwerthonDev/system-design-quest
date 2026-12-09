import { evaluateSimulation, withMissionWorkload, type ArchitectureGraph, type BossEncounter, type BossEvent, type MissionWorkload, type SimulationEvaluation } from '@sdq/shared';
import { getLocale } from '../i18n/locale';
import type { FxEvent } from '../vfx/fx-events';
import { createBossFight, type BossView } from './boss-fight';
import { mountBossHud } from './boss-hud';

export interface BossTimer {
  every(ms: number, fn: () => void): unknown;
  cancel(handle: unknown): void;
}

export interface BossMountOptions {
  host: HTMLElement;
  encounter: BossEncounter;
  workload: MissionWorkload;
  isRunning(): boolean;
  /** Simulation speed (1×/2×/5×): the fight runs on game seconds. */
  speed(): number;
  /** Capacity factor at the mission load and the node that saturates first. */
  judge(): { held: number | null; bottleneck: { id: string | null; label: string | null } };
  startHorde(): void;
  /** "Concluir missão" on the win card. */
  finish?(): void;
  emit(event: FxEvent): void;
  still(): boolean;
  setPressureSource?(source: ((graph: ArchitectureGraph) => SimulationEvaluation | null) | null): void;
  refreshPressures?(): void;
  /** Every change of the fight (phase, status), so the dock can follow the phase load. */
  onChange?(view: BossView): void;
  now?(): number;
  timer?: BossTimer;
}

export interface BossMount {
  /** One step of the loop (the timer calls it; tests call it by hand). */
  tick(): void;
  view(): BossView;
  /** Leaving the canvas hides the intro and end cards (the fight result stays in `view`). */
  dismiss(): void;
  destroy(): void;
}

const TICK_MS = 200;
/** A hidden tab or a stalled frame never jumps the fight forward. */
const MAX_STEP_MS = 500;

const windowTimer: BossTimer = {
  every: (ms, fn) => window.setInterval(fn, ms),
  cancel: (handle) => window.clearInterval(handle as number),
};

/**
 * The last mission's horde as a boss fight (AD-117): releasing the horde summons the boss, each phase raises
 * the traffic the canvas feels, and the fight ends in a boss moment. The mission's score never depends on it.
 */
export function mountBoss(options: BossMountOptions): BossMount {
  const { encounter } = options;
  const now = options.now ?? (() => performance.now());
  const timer = options.timer ?? windowTimer;
  const name = (): string => encounter.name[getLocale()];
  let lastJudge = options.judge();
  let wasRunning = false;
  let lastAt = now();
  let pressureAt: number | null = null;

  const publishState = (): void => {
    if (typeof window !== 'undefined' && window.__GAME_STATE__) window.__GAME_STATE__.boss = { id: encounter.id, ...fight.view() };
  };

  const applyPressure = (view: BossView): void => {
    const multiplier = view.status === 'fighting' ? view.multiplier : null;
    if (multiplier === pressureAt) return;
    pressureAt = multiplier;
    if (multiplier == null) options.setPressureSource?.(null);
    else options.setPressureSource?.((graph) => (graph.nodes.length === 0 ? null : evaluateSimulation(withMissionWorkload(graph, options.workload, multiplier))));
    options.refreshPressures?.();
  };

  const toFx = (event: BossEvent): FxEvent => {
    const loc = getLocale();
    switch (event.kind) {
      case 'phase': {
        const phase = encounter.phases[event.index]!;
        return { kind: 'boss.phase', index: event.index, total: encounter.phases.length, name: phase.name[loc], multiplier: phase.multiplier };
      }
      case 'warning': {
        const phase = encounter.phases[event.index]!;
        return { kind: 'boss.warning', index: event.index, name: phase.name[loc], multiplier: phase.multiplier, inSec: event.inSec };
      }
      case 'strain':
        return { kind: 'boss.strain', seconds: event.seconds, of: encounter.breakAfterSec, nodeId: lastJudge.bottleneck.id, label: event.bottleneck };
      case 'steady':
        return { kind: 'boss.steady' };
      case 'won':
        return { kind: 'boss.slain', name: name() };
      case 'lost':
        return { kind: 'boss.prevailed', name: name(), phase: encounter.phases[event.phaseIndex]!.name[loc], nodeId: lastJudge.bottleneck.id, label: event.bottleneck };
    }
  };

  const hud = mountBossHud(options.host, {
    encounter,
    still: options.still,
    onRetry: () => {
      if (!options.isRunning()) options.startHorde();
      begin();
    },
    onClose: () => publishState(),
    ...(options.finish ? { onFinish: options.finish } : {}),
  });

  const fight = createBossFight({
    encounter,
    judge: () => {
      lastJudge = options.judge();
      return { held: lastJudge.held, bottleneck: lastJudge.bottleneck.label };
    },
    onEvent: (event) => options.emit(toFx(event)),
  });

  const sync = (): void => {
    const view = fight.view();
    hud.render(view);
    applyPressure(view);
    publishState();
    options.onChange?.(view);
  };

  function begin(): void {
    wasRunning = true;
    lastAt = now();
    options.emit({ kind: 'boss.entered', name: name(), epithet: encounter.epithet[getLocale()] });
    hud.showIntro();
    fight.start();
    sync();
  }

  const cancel = (): void => {
    if (fight.view().status === 'fighting') {
      fight.stop();
      hud.hide();
    }
    sync();
  };

  const tick = (): void => {
    const running = options.isRunning();
    const at = now();
    const step = Math.min(MAX_STEP_MS, Math.max(0, at - lastAt));
    lastAt = at;
    if (running && !wasRunning) {
      if (options.judge().held != null) begin();
      return;
    }
    if (!running && wasRunning) {
      wasRunning = false;
      cancel();
      return;
    }
    if (!running || fight.view().status !== 'fighting') return;
    const before = fight.view();
    fight.advance(step * Math.max(0, options.speed()));
    const after = fight.view();
    if (after.t !== before.t || after.status !== before.status) sync();
  };

  const handle = timer.every(TICK_MS, tick);
  publishState();

  return {
    tick,
    view: () => fight.view(),
    dismiss: () => hud.dismiss(),
    destroy() {
      timer.cancel(handle);
      if (pressureAt != null) options.setPressureSource?.(null);
      hud.destroy();
      if (typeof window !== 'undefined' && window.__GAME_STATE__) delete window.__GAME_STATE__.boss;
    },
  };
}
