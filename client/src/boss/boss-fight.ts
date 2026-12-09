import {
  advanceBossFight,
  bossDuration,
  bossHealth,
  bossMomentAt,
  bossOpening,
  startBossFight,
  type BossEncounter,
  type BossEvent,
  type BossFight,
  type BossJudge,
} from '@sdq/shared';

export type BossFightStatus = 'idle' | BossFight['status'];

export interface BossView {
  status: BossFightStatus;
  /** Game seconds fought. */
  t: number;
  duration: number;
  /** 0–1, traffic still to come. */
  hp: number;
  phaseIndex: number;
  multiplier: number;
  warning: { index: number; inSec: number } | null;
  strain: number;
  breaker: string | null;
}

export interface BossFightOptions {
  encounter: BossEncounter;
  judge(): BossJudge;
  onEvent(event: BossEvent, view: BossView): void;
}

export interface BossFightController {
  start(): void;
  /** Real milliseconds times the simulation speed: the fight moves in whole game seconds. */
  advance(gameMs: number): void;
  stop(): void;
  view(): BossView;
}

export function createBossFight(options: BossFightOptions): BossFightController {
  const { encounter } = options;
  const duration = bossDuration(encounter);
  let fight: BossFight | null = null;
  let carriedMs = 0;

  const view = (): BossView => {
    if (!fight) {
      const moment = bossMomentAt(encounter, 0);
      return { status: 'idle', t: 0, duration, hp: 1, phaseIndex: 0, multiplier: moment.multiplier, warning: null, strain: 0, breaker: null };
    }
    const moment = bossMomentAt(encounter, Math.min(fight.t, duration - 1));
    return {
      status: fight.status,
      t: fight.t,
      duration,
      hp: bossHealth(encounter, fight),
      phaseIndex: moment.phaseIndex,
      multiplier: moment.multiplier,
      warning: fight.status === 'fighting' ? moment.warning : null,
      strain: fight.strain,
      breaker: fight.breaker,
    };
  };

  return {
    start() {
      fight = startBossFight();
      carriedMs = 0;
      const now = view();
      for (const event of bossOpening(encounter)) options.onEvent(event, now);
    },
    advance(gameMs) {
      if (!fight || fight.status !== 'fighting' || gameMs <= 0) return;
      carriedMs += gameMs;
      const whole = Math.floor(carriedMs / 1000);
      if (whole === 0) return;
      carriedMs -= whole * 1000;
      const result = advanceBossFight(encounter, fight, fight.t + whole, options.judge());
      fight = result.fight;
      const now = view();
      for (const event of result.events) options.onEvent(event, now);
    },
    stop() {
      fight = null;
      carriedMs = 0;
    },
    view,
  };
}
