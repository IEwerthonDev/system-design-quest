import type { MissionId, MissionText } from './types';

export interface BossPhase {
  id: string;
  name: MissionText;
  /** Traffic over the mission load while the phase lasts. */
  multiplier: number;
  durationSec: number;
}

export interface BossEncounter {
  id: string;
  mission: MissionId;
  name: MissionText;
  epithet: MissionText;
  phases: readonly BossPhase[];
  /** Seconds of warning before a phase with more traffic than the current one. */
  warnSec: number;
  /** Seconds in a row the drawing may give way before the boss wins. */
  breakAfterSec: number;
}

export type BossStatus = 'fighting' | 'won' | 'lost';

export interface BossFight {
  /** Whole game seconds already fought. */
  t: number;
  status: BossStatus;
  /** Seconds in a row the drawing has been giving way. */
  strain: number;
  /** The node that gave way last, while it does. */
  breaker: string | null;
}

/** What the drawing holds right now: capacity factor at the mission load (1 = all of it) and the first node to give way. */
export interface BossJudge {
  held: number | null;
  bottleneck: string | null;
}

export type BossEvent =
  | { kind: 'phase'; index: number }
  | { kind: 'warning'; index: number; inSec: number }
  | { kind: 'strain'; seconds: number; bottleneck: string | null }
  | { kind: 'steady' }
  | { kind: 'won' }
  | { kind: 'lost'; phaseIndex: number; bottleneck: string | null };

export interface BossMoment {
  phaseIndex: number;
  multiplier: number;
  /** The next, bigger phase about to start, if it is within the warning window. */
  warning: { index: number; inSec: number } | null;
}

const t = (pt: string, en: string): MissionText => ({ 'pt-BR': pt, en });

/** D1 is the last and hardest mission of the track: its horde is the Black Friday rush. ×2 is the Friday lunch (D1_LUNCH). */
export const BLACK_FRIDAY: BossEncounter = {
  id: 'black-friday',
  mission: 'delivery-app',
  name: t('Black Friday', 'Black Friday'),
  epithet: t('O pico de tráfego que devora servidores', 'The traffic peak that devours servers'),
  phases: [
    { id: 'storefront', name: t('Vitrine acesa', 'Storefront lit'), multiplier: 1, durationSec: 8 },
    { id: 'first-deals', name: t('Primeiras ofertas', 'First deals'), multiplier: 1.5, durationSec: 10 },
    { id: 'midnight', name: t('Meia-noite', 'Midnight'), multiplier: 2, durationSec: 10 },
    { id: 'cart-frenzy', name: t('Fúria do carrinho', 'Cart frenzy'), multiplier: 2.5, durationSec: 10 },
  ],
  warnSec: 3,
  breakAfterSec: 3,
};

const ENCOUNTERS: readonly BossEncounter[] = [BLACK_FRIDAY];

export function bossOf(missionId: string | null | undefined): BossEncounter | null {
  return ENCOUNTERS.find((e) => e.mission === missionId) ?? null;
}

export function bossDuration(encounter: BossEncounter): number {
  return encounter.phases.reduce((sum, p) => sum + p.durationSec, 0);
}

/** Traffic the whole fight throws at the drawing, in mission-load seconds. */
export function bossTotalTraffic(encounter: BossEncounter): number {
  return encounter.phases.reduce((sum, p) => sum + p.multiplier * p.durationSec, 0);
}

function phaseStart(encounter: BossEncounter, index: number): number {
  return encounter.phases.slice(0, index).reduce((sum, p) => sum + p.durationSec, 0);
}

export function bossMomentAt(encounter: BossEncounter, second: number): BossMoment {
  const last = encounter.phases.length - 1;
  let index = last;
  for (let i = 0; i <= last; i++) {
    if (second < phaseStart(encounter, i + 1)) {
      index = i;
      break;
    }
  }
  const phase = encounter.phases[index]!;
  const next = encounter.phases[index + 1];
  const inSec = phaseStart(encounter, index + 1) - second;
  const warning = next && next.multiplier > phase.multiplier && inSec <= encounter.warnSec ? { index: index + 1, inSec } : null;
  return { phaseIndex: index, multiplier: phase.multiplier, warning };
}

/** Share of the fight's traffic still to come (1 at the start, 0 when the boss falls). */
export function bossHealth(encounter: BossEncounter, fight: BossFight): number {
  if (fight.status === 'won') return 0;
  const total = bossTotalTraffic(encounter);
  let gone = 0;
  for (let s = 0; s < Math.min(fight.t, bossDuration(encounter)); s++) gone += bossMomentAt(encounter, s).multiplier;
  return Math.max(0, Math.min(1, 1 - gone / total));
}

export function holdsAt(judge: BossJudge, multiplier: number): boolean {
  return judge.held != null && judge.held >= multiplier;
}

/** Share of the current phase's traffic the drawing holds (1 = all of it): the capacity factor over the phase multiplier. */
export function heldInPhase(held: number | null, multiplier: number): number | null {
  if (held == null) return null;
  return multiplier > 0 ? held / multiplier : held;
}

/** The load the mission dock shows: the phase's during the fight and the phase it fell in after a defeat; the mission's otherwise. */
export function dockMultiplier(status: BossStatus | 'idle', multiplier: number): number {
  return status === 'fighting' || status === 'lost' ? multiplier : 1;
}

export function startBossFight(): BossFight {
  return { t: 0, status: 'fighting', strain: 0, breaker: null };
}

/** The opening events of a fight: the first phase, and its warning if the second one is already near. */
export function bossOpening(encounter: BossEncounter): BossEvent[] {
  const moment = bossMomentAt(encounter, 0);
  return [{ kind: 'phase', index: 0 }, ...(moment.warning ? [{ kind: 'warning' as const, ...moment.warning }] : [])];
}

/**
 * Plays the fight up to whole second `toSec`, judging each second with the drawing in place now. The boss
 * loses health as its traffic goes by; the drawing loses when it gives way `breakAfterSec` seconds in a row.
 */
export function advanceBossFight(encounter: BossEncounter, fight: BossFight, toSec: number, judge: BossJudge): { fight: BossFight; events: BossEvent[] } {
  const events: BossEvent[] = [];
  if (fight.status !== 'fighting') return { fight, events };
  const end = bossDuration(encounter);
  let { t: second, strain, breaker } = fight;
  const target = Math.min(Math.floor(toSec), end);
  while (second < target) {
    const moment = bossMomentAt(encounter, second);
    if (holdsAt(judge, moment.multiplier)) {
      if (strain > 0) events.push({ kind: 'steady' });
      strain = 0;
      breaker = null;
    } else {
      strain += 1;
      breaker = judge.bottleneck;
      events.push({ kind: 'strain', seconds: strain, bottleneck: breaker });
      if (strain >= encounter.breakAfterSec) {
        events.push({ kind: 'lost', phaseIndex: moment.phaseIndex, bottleneck: breaker });
        return { fight: { t: second + 1, status: 'lost', strain, breaker }, events };
      }
    }
    second += 1;
    if (second >= end) {
      events.push({ kind: 'won' });
      return { fight: { t: second, status: 'won', strain: 0, breaker: null }, events };
    }
    const now = bossMomentAt(encounter, second);
    if (now.phaseIndex !== moment.phaseIndex) events.push({ kind: 'phase', index: now.phaseIndex });
    if (now.warning && (!moment.warning || moment.warning.index !== now.warning.index)) events.push({ kind: 'warning', ...now.warning });
  }
  return { fight: { t: second, status: 'fighting', strain, breaker }, events };
}
