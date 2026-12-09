import { describe, expect, it } from 'vitest';
import { D1_LUNCH } from './fichas/d1-delivery-app';
import { MISSION_FIXTURES, MISSIONS, getMission } from './fichas';
import { evaluateMission } from './evaluate-mission';
import {
  advanceBossFight,
  BLACK_FRIDAY,
  bossDuration,
  bossHealth,
  bossMomentAt,
  bossOf,
  bossOpening,
  bossTotalTraffic,
  dockMultiplier,
  heldInPhase,
  startBossFight,
  type BossEvent,
  type BossJudge,
} from './boss';

const holding = (held: number, bottleneck: string | null = 'App Server'): BossJudge => ({ held, bottleneck });

function fightThrough(judge: BossJudge) {
  return advanceBossFight(BLACK_FRIDAY, startBossFight(), bossDuration(BLACK_FRIDAY), judge);
}

function capacityOf(level: 'bad' | 'ok' | 'great'): BossJudge {
  const mission = getMission('delivery-app')!;
  const evaluation = evaluateMission(mission, MISSION_FIXTURES[`delivery-app/${level}`]!);
  const held = evaluation.gauges.find((g) => g.metric === 'capacityFactor')?.value ?? null;
  return { held, bottleneck: null };
}

describe('Black Friday, o chefe da campanha (AD-117)', () => {
  it('é a luta da última missão da trilha, e só dela', () => {
    const last = MISSIONS[MISSIONS.length - 1]!;
    expect(last.tier).toBe('D1');
    expect(bossOf(last.id)).toBe(BLACK_FRIDAY);
    for (const mission of MISSIONS.slice(0, -1)) expect(bossOf(mission.id)).toBeNull();
    expect(bossOf(null)).toBeNull();
  });

  it('as fases só sobem e uma delas é o almoço de sexta da missão', () => {
    const multipliers = BLACK_FRIDAY.phases.map((p) => p.multiplier);
    expect([...multipliers].sort((a, b) => a - b)).toEqual(multipliers);
    expect(new Set(multipliers).size).toBe(multipliers.length);
    expect(multipliers).toContain(D1_LUNCH.magnitude);
    expect(multipliers[0]).toBe(1);
  });

  it('avisa antes de cada pico maior, nunca antes da primeira fase', () => {
    expect(bossMomentAt(BLACK_FRIDAY, 0)).toEqual({ phaseIndex: 0, multiplier: 1, warning: null });
    const firstEnd = BLACK_FRIDAY.phases[0]!.durationSec;
    expect(bossMomentAt(BLACK_FRIDAY, firstEnd - BLACK_FRIDAY.warnSec).warning).toEqual({ index: 1, inSec: BLACK_FRIDAY.warnSec });
    expect(bossMomentAt(BLACK_FRIDAY, firstEnd - BLACK_FRIDAY.warnSec - 1).warning).toBeNull();
    expect(bossMomentAt(BLACK_FRIDAY, firstEnd).phaseIndex).toBe(1);
    expect(bossMomentAt(BLACK_FRIDAY, bossDuration(BLACK_FRIDAY) - 1).warning).toBeNull();
  });

  it('a vida do chefe é o tráfego que falta e cai enquanto o desenho aguenta', () => {
    const start = startBossFight();
    expect(bossHealth(BLACK_FRIDAY, start)).toBe(1);
    const { fight } = advanceBossFight(BLACK_FRIDAY, start, 8, holding(3));
    expect(bossHealth(BLACK_FRIDAY, fight)).toBeCloseTo(1 - 8 / bossTotalTraffic(BLACK_FRIDAY));
    const later = advanceBossFight(BLACK_FRIDAY, fight, 18, holding(3)).fight;
    expect(bossHealth(BLACK_FRIDAY, later)).toBeLessThan(bossHealth(BLACK_FRIDAY, fight));
  });

  it('um desenho que segura o pico maior derruba o chefe com vida zero', () => {
    const { fight, events } = fightThrough(holding(2.5));
    expect(fight.status).toBe('won');
    expect(bossHealth(BLACK_FRIDAY, fight)).toBe(0);
    expect(events.filter((e) => e.kind === 'phase').map((e) => (e as Extract<BossEvent, { kind: 'phase' }>).index)).toEqual([1, 2, 3]);
    expect(events.filter((e) => e.kind === 'warning')).toHaveLength(3);
    expect(events.at(-1)).toEqual({ kind: 'won' });
    expect(events.some((e) => e.kind === 'strain')).toBe(false);
  });

  it('cedendo três segundos seguidos o chefe vence e diz quem cedeu', () => {
    const { fight, events } = fightThrough(holding(1.2, 'SQL'));
    expect(fight.status).toBe('lost');
    expect(fight.t).toBe(BLACK_FRIDAY.phases[0]!.durationSec + BLACK_FRIDAY.breakAfterSec);
    expect(events.at(-1)).toEqual({ kind: 'lost', phaseIndex: 1, bottleneck: 'SQL' });
    expect(bossHealth(BLACK_FRIDAY, fight)).toBeGreaterThan(0);
  });

  it('consertar no meio do aperto zera a contagem e a luta segue', () => {
    let { fight } = advanceBossFight(BLACK_FRIDAY, startBossFight(), 10, holding(1.2));
    expect(fight.strain).toBe(2);
    expect(fight.breaker).toBe('App Server');
    const fixed = advanceBossFight(BLACK_FRIDAY, fight, 11, holding(3));
    fight = fixed.fight;
    expect(fixed.events).toContainEqual({ kind: 'steady' });
    expect(fight).toMatchObject({ status: 'fighting', strain: 0, breaker: null });
  });

  it('sem desenho que meça não há como segurar', () => {
    expect(fightThrough({ held: null, bottleneck: null }).fight.status).toBe('lost');
  });

  it('luta encerrada não anda mais e a abertura anuncia a primeira fase', () => {
    const lost = fightThrough(holding(0.5)).fight;
    expect(advanceBossFight(BLACK_FRIDAY, lost, 99, holding(9))).toEqual({ fight: lost, events: [] });
    expect(bossOpening(BLACK_FRIDAY)).toEqual([{ kind: 'phase', index: 0 }]);
  });

  it('referências da D1: o desenho ruim cai na segunda fase, o bom e o ótimo vencem', () => {
    expect(fightThrough(capacityOf('bad')).fight).toMatchObject({ status: 'lost' });
    expect(fightThrough(capacityOf('bad')).events.at(-1)).toMatchObject({ kind: 'lost', phaseIndex: 1 });
    expect(fightThrough(capacityOf('ok')).fight.status).toBe('won');
    expect(fightThrough(capacityOf('great')).fight.status).toBe('won');
  });

  it('o quanto o desenho segura acompanha a fase: a referência ruim segura a fase ×1 inteira e cede na ×1,5', () => {
    const bad = capacityOf('bad').held!;
    expect(heldInPhase(bad, 1)).toBeGreaterThanOrEqual(1);
    expect(heldInPhase(bad, 1.5)).toBeLessThan(1);
    expect(heldInPhase(3, 2.5)).toBeCloseTo(1.2);
    expect(heldInPhase(null, 2)).toBeNull();
  });

  it('depois da derrota a carga da missão fica na fase em que o desenho cedeu, sem afirmar que segura a horda', () => {
    const bad = capacityOf('bad').held!;
    const lost = fightThrough(capacityOf('bad'));
    const multiplier = bossMomentAt(BLACK_FRIDAY, lost.fight.t - 1).multiplier;
    expect(multiplier).toBe(1.5);
    expect(dockMultiplier('lost', multiplier)).toBe(1.5);
    expect(heldInPhase(bad, dockMultiplier('lost', multiplier))).toBeLessThan(1);
    expect(dockMultiplier('fighting', 2.5)).toBe(2.5);
    expect(dockMultiplier('won', 2.5)).toBe(1);
    expect(dockMultiplier('idle', 1)).toBe(1);
  });
});
