import { describe, expect, it } from 'vitest';
import type { ActiveCurse } from './effects';
import { loadAt, ROGUE_RULES_V3 as R } from './rules';
import { budgetDamage, costDamage, finalScore, p99Damage, roundPoints, waveDamage } from './score';
import { ROGUE_START_GRAPH } from './run';
import { CACHED, drawing, START } from './test-graphs';
import { runWave, strikeStart, type WaveState } from './wave';

function state(round: number, curses: ActiveCurse[] = [], extra: Partial<WaveState> = {}): WaveState {
  return { seed: 1234, round, curses, relics: [], bonusCapUsd: 0, ...extra };
}

describe('runWave', () => {
  it('returns the same result for the same input', () => {
    const s = state(5, [{ curseId: 'traffic_surge', tier: 1, targetNodeId: null, since: 2 }, { curseId: 'missing_index', tier: 1, targetNodeId: 'sql', since: 4 }]);
    const a = runWave(CACHED, s, R);
    expect(runWave(CACHED, s, R)).toEqual(a);
    expect(a).toMatchSnapshot();
  });

  it('a persistent curse acts in every stretch and a strike only in [start, start + 20)', () => {
    const s = state(3, [{ curseId: 'traffic_surge', tier: 2, targetNodeId: null, since: 2 }, { curseId: 'bad_peering', tier: 1, targetNodeId: null, since: 2 }]);
    const w = runWave(START, s, R);
    const start = strikeStart(1234, 3, 'traffic_surge', R);
    expect(start).toBeGreaterThanOrEqual(10);
    expect(start).toBeLessThan(40);
    for (const seg of w.segments) {
      expect(seg.active).toContain('bad_peering');
      expect(seg.active.includes('traffic_surge')).toBe(seg.t0 >= start && seg.t0 < start + 20);
    }
    expect(w.segments.filter((x) => x.active.includes('traffic_surge')).reduce((t, x) => t + x.t1 - x.t0, 0)).toBe(20);
    const surged = w.segments.find((x) => x.active.includes('traffic_surge'))!;
    expect(surged.ingressRps).toBe(2 * Math.round(2100 * loadAt(surged.t0, R)));
  });

  it('the starting drawing, round 1, no curse: clean', () => {
    const w = runWave(ROGUE_START_GRAPH, state(1), R, { withBottleneck: true });
    expect(w.outcome).toBe('clean');
    expect(w.damage.total).toBe(0);
    expect(w.rps).toBe(1000);
    expect(w.capUsd).toBe(650);
    expect(w.costUsd).toBeLessThanOrEqual(w.capUsd);
  });

  it('a lone SQL primary sits at ~99.5 % in steady state and already burns the 99.5 % budget in round 1', () => {
    const w = runWave(START, state(1), R);
    expect(w.availabilityMin).toBeLessThan(R.slo.availability);
    expect(w.availabilityMin).toBeGreaterThan(99.4);
    expect(w.budgetUsedPct).toBeGreaterThan(100);
  });

  it('the starting drawing, round 4 (3,050 RPS): wounded, App Server bottleneck, above the p99 from the end of the ramp on', () => {
    const w = runWave(ROGUE_START_GRAPH, state(4), R, { withBottleneck: true });
    expect(w.outcome).toBe('wounded');
    expect(w.bottleneckLabel).toBe('App Server');
    expect(w.p99BreachS).toBe(R.wave.seconds - R.wave.profile[0]!.to);
  });

  it('a curse that heats another node: the clean bottleneck stays App Server and the wave names SQL and the curse', () => {
    const w = runWave(ROGUE_START_GRAPH, state(3, [{ curseId: 'missing_index', tier: 1, targetNodeId: 'sql', since: 2 }]), R, { withBottleneck: true });
    expect(w.bottleneckLabel).toBe('App Server');
    expect(w.bottleneckId).toBe('app');
    expect(w.peakNodeId).toBe('sql');
    expect(w.peakLabel).toBe('SQL');
    expect(w.peakCurses).toEqual(['missing_index']);
  });

  it('without withBottleneck the explanation fields stay out', () => {
    const w = runWave(ROGUE_START_GRAPH, state(4), R);
    expect(w.bottleneckLabel).toBeNull();
    expect('peakCurses' in w).toBe(false);
  });

  it('cost above the ceiling wounds and drops the efficiency bonus', () => {
    const w = runWave(CACHED, state(1, [], { bonusCapUsd: -600 }), R);
    expect(w.costUsd).toBeGreaterThan(w.capUsd);
    expect(w.outcome).toBe('wounded');
    expect(w.damage.cost).toBeGreaterThan(0);
    expect(w.efficient).toBe(false);
  });

  it('the error budget flask multiplies the budget by 1.5', () => {
    const curses: ActiveCurse[] = [{ curseId: 'traffic_surge', tier: 3, targetNodeId: null, since: 2 }];
    const plain = runWave(START, state(3, curses), R);
    const flask = runWave(START, state(3, curses, { relics: [{ relicId: 'budget_flask', since: 2, charges: null }] }), R);
    expect(flask.budgetUsedPct).toBeCloseTo(plain.budgetUsedPct / 1.5, 0);
  });
});

describe('damage and points (spec §5.5/5.6 with BALANCEAMENTO §6)', () => {
  it.each([
    [100, 0], [100.1, 0], [150, 9], [200, 15], [400, 30], [600, 39], [1000, 50], [1440, 58], [1600, 60], [99999, 60],
  ])('budget %d %% burns → %d', (pct, dmg) => {
    expect(budgetDamage(pct, R)).toBe(dmg);
  });

  it.each([[0, 0], [6, 0], [7, 5], [12, 5], [13, 10], [20, 15], [60, 30]])('p99 %d s above → %d', (s, dmg) => {
    expect(p99Damage(s, R)).toBe(dmg);
  });

  it('cost: 5 per started 10 % above the ceiling', () => {
    expect(costDamage(1000, 1000, R)).toBe(0);
    expect(costDamage(1001, 1000, R)).toBe(5);
    expect(costDamage(1100, 1000, R)).toBe(5);
    expect(costDamage(1101, 1000, R)).toBe(10);
    expect(waveDamage(323, 20, 1100, 1000, R)).toEqual({ budget: 25, p99: 15, cost: 5, total: 45 });
  });

  it('points: floor(100 × r × (1 + 0.15 Σ) × Q × E)', () => {
    expect(roundPoints(5, 5, 'clean', true, R)).toBe(962);
    expect(roundPoints(6, 5, 'clean', true, R)).toBe(1155);
    expect(roundPoints(1, 0, 'clean', false, R)).toBe(100);
    expect(roundPoints(3, 0, 'wounded', true, R)).toBe(165);
    expect(roundPoints(4, 2, 'wounded', false, R)).toBe(260);
  });

  it('final score: victory × 1.5, cash out keeps the spoils, broken keeps 25 %', () => {
    expect(finalScore(1001, 'victory', R)).toBe(1501);
    expect(finalScore(1001, 'cashout', R)).toBe(1001);
    expect(finalScore(1001, 'broken', R)).toBe(250);
  });
});

describe('the gateway circuit breaker option leaves the Ultimatum as ruleset v3 had it (AD-083, AD-139)', () => {
  const gated = (circuitBreaker?: boolean) =>
    drawing(
      [['client', 'client_web'], ['gw', 'api_gateway', 1, { kind: 'api_gateway', retryMax: 3, retryBudgetPct: 300, ...(circuitBreaker === undefined ? {} : { circuitBreaker }) }], ['app', 'app_server', 2], ['sql', 'sql_db', 1, { kind: 'sql_db', replicationFactor: 2 }]],
      ['client>gw', 'gw>app', 'app>sql'],
    );

  it('a wave with retry storm and a slow app gives the same result with the breaker on, off or absent', () => {
    const s = state(6, [{ curseId: 'retry_storm', tier: 2, targetNodeId: null, since: 3 }, { curseId: 'zombie_instance', tier: 2, targetNodeId: 'app', since: 5 }]);
    const absent = runWave(gated(), s, R);
    expect(runWave(gated(true), s, R)).toEqual(absent);
    expect(runWave(gated(false), s, R)).toEqual(absent);
  });
});


describe('idempotency leaves the Ultimatum as ruleset v3 had it (AD-083, AD-142)', () => {
  const keyed = (idempotency?: boolean) =>
    drawing(
      [['client', 'client_web'], ['lb', 'load_balancer'], ['app', 'app_server', 3, { kind: 'compute', stateless: true, maxRpsPerReplica: 0, ...(idempotency === undefined ? {} : { idempotency }) }], ['sql', 'sql_db', 1, { kind: 'sql_db', replicationFactor: 2 }]],
      ['client>lb', 'lb>app', 'app>sql'],
    );

  it('a wave gives the same result with idempotency on, off or absent', () => {
    const s = state(6, [{ curseId: 'retry_storm', tier: 2, targetNodeId: null, since: 3 }]);
    const absent = runWave(keyed(), s, R);
    expect(runWave(keyed(true), s, R)).toEqual(absent);
    expect(runWave(keyed(false), s, R)).toEqual(absent);
  });
});
