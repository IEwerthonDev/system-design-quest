import { describe, expect, it } from 'vitest';
import type { CacheConfig } from '../schema/architecture-graph';
import { normalizeGraph } from '../schema/normalize-graph';
import { evaluateSimulation } from '../simulation/evaluate-simulation';
import type { BoonId } from './boons';
import { boonWaveHooks, postmortemTarget, type ActiveBoon, type BoonIntensity } from './boon-effects';
import type { ActiveCurse } from './effects';
import { assess, eligibleCurses, type OfferState } from './offer';
import { ROGUE_RULES_V3 as R } from './rules';
import { drawing } from './test-graphs';
import { runWave, waveGraph, type WaveState } from './wave';

const G = normalizeGraph(
  drawing(
    [['client', 'client_web'], ['lb', 'load_balancer'], ['gw', 'api_gateway', 1, { kind: 'api_gateway', retryMax: 0 }], ['app', 'app_server', 3], ['cache', 'cache_redis', 1, { kind: 'cache', hitRate: 90 }], ['sql', 'sql_db', 1, { kind: 'sql_db', replicationFactor: 2 }], ['mq', 'message_queue'], ['w', 'worker', 2, { kind: 'worker', concurrency: 16, dlq: true }]],
    ['client>lb', 'lb>gw', 'gw>app', 'app>cache', 'app>sql', 'app>mq', 'mq>w', 'w>sql'],
  ),
);

function boon(boonId: BoonId, extra: Partial<ActiveBoon> = {}, intensity: BoonIntensity = 100): ActiveBoon {
  return { boonId, from: 1, until: 9, charges: null, intensity, target: null, ...extra };
}

function stretchOf(boons: ActiveBoon[], round = 4) {
  const hooks = boonWaveHooks(boons, round, R);
  const g0 = waveGraph(G, 3050, R.slo, R);
  return { hooks, g0, out: hooks.stretch!(g0, evaluateSimulation(g0)) };
}

function wave(boons: ActiveBoon[], curses: ActiveCurse[] = [], round = 4) {
  const s: WaveState = { seed: 77, round, curses, relics: [], bonusCapUsd: 0 };
  return runWave(G, s, R, { hooks: boonWaveHooks(boons, round, R) });
}

describe('boon effects on the wave', () => {
  it('Café: compute nodes ×1.15', () => {
    expect(stretchOf([boon('coffee')]).out.extraChaos![0]!.capacityMultiplierByNode).toEqual({ app: 1.15 });
  });

  it('Pré-escala: everything but stores ×1.20, paying 15 % more on those nodes', () => {
    const { hooks, g0, out } = stretchOf([boon('pre_scale')]);
    const cap = out.extraChaos![0]!.capacityMultiplierByNode;
    expect(cap).toMatchObject({ lb: 1.2, gw: 1.2, app: 1.2, cache: 1.2, w: 1.2 });
    expect(cap.sql).toBeUndefined();
    const cost = evaluateSimulation(g0).costByNode!;
    const after = hooks.costByNode!(g0, cost, evaluateSimulation(g0));
    expect(after.app).toBeCloseTo(cost.app! * 1.15, 6);
    expect(after.sql).toBe(cost.sql);
  });

  it('Autoscaling arrives late: nothing on the wave it was taken for, then +20 % on compute nodes at 70 % or more, which cost 20 % more', () => {
    const g0 = waveGraph(G, 6400, R.slo, R);
    const base = evaluateSimulation(g0);
    expect(Math.round(base.runtime.app!.utilization * 100)).toBeGreaterThanOrEqual(70);
    const taken = boonWaveHooks([boon('autoscaling', { from: 6, until: 8 })], 6, R);
    expect(taken.stretch!(g0, base).extraChaos![0]!.capacityMultiplierByNode).toEqual({});
    expect(taken.costByNode).toBeUndefined();
    const next = boonWaveHooks([boon('autoscaling', { from: 6, until: 8 })], 7, R);
    expect(next.stretch!(g0, base).extraChaos![0]!.capacityMultiplierByNode).toEqual({ app: 1.2 });
    expect(next.costByNode!(g0, base.costByNode!, base).app).toBeCloseTo(base.costByNode!.app! * 1.2, 6);
    const cold = stretchOf([boon('autoscaling', { from: 0 })], 1);
    expect(cold.out.extraChaos![0]!.capacityMultiplierByNode).toEqual({});
  });

  it('Autoscaling never saves a 20 s strike on the wave it was taken for', () => {
    const surge: ActiveCurse[] = [{ curseId: 'traffic_surge', tier: 3, targetNodeId: null, since: 2 }];
    expect(wave([boon('autoscaling', { from: 4, until: 6 })], surge)).toEqual(wave([], surge));
  });

  it('Contrapressão: the queue gets a depth limit and hands the excess back as 429; nobody consumes faster', () => {
    const { out, g0 } = stretchOf([boon('backpressure')], 8);
    const fx = out.extraChaos![0]!;
    expect(fx.capacityMultiplierByNode).toEqual({});
    expect(fx.boundedQueues).toBe(true);
    const flood = waveGraph(G, 30_000, R.slo, R);
    const open = evaluateSimulation(flood);
    const bounded = evaluateSimulation(flood, fx);
    expect(open.runtime.mq!.queueLagSeconds).toBeGreaterThan(0);
    expect(open.backpressureRejectedRps).toBe(0);
    expect(bounded.runtime.mq!.queueLagSeconds).toBe(0);
    expect(bounded.backpressureRejectedRps).toBeGreaterThan(0);
    expect(bounded.runtime.w!.capacityRps).toBe(open.runtime.w!.capacityRps);
    expect(bounded.runtime.w!.servedRps).toBe(open.runtime.w!.servedRps);
    expect(bounded.runtime.w!.utilization).toBeLessThanOrEqual(1);
    expect(bounded.availability).toBe(open.availability);
    expect(g0).toBeDefined();
  });

  it('Índice certeiro: SQL service ×0.75 and multiplies over Índice esquecido (×3 → ×2.25)', () => {
    const fx = stretchOf([boon('right_index')]).out.extraChaos![0]!;
    expect(fx.serviceMultiplierByNode.sql).toBe(0.75);
    expect(fx.capacityMultiplierByNode.sql).toBeCloseTo(4 / 3, 10);
    const w = wave([boon('right_index')], [{ curseId: 'missing_index', tier: 2, targetNodeId: 'sql', since: 2 }]);
    const plain = wave([], [{ curseId: 'missing_index', tier: 2, targetNodeId: 'sql', since: 2 }]);
    expect(w.peakPct).toBeLessThan(plain.peakPct);
  });

  it('Cache quente: misses ×0.75, and the warmer rate survives normalizing; nothing during a stampede', () => {
    const { out, g0 } = stretchOf([boon('warm_cache')]);
    const before = (g0.nodes.find((n) => n.id === 'cache')!.config as CacheConfig).hitRate;
    const g = normalizeGraph(out.preTransforms![0]!(normalizeGraph(g0)));
    expect((g.nodes.find((n) => n.id === 'cache')!.config as CacheConfig).hitRate).toBeCloseTo(100 - (100 - before) * 0.75, 0);
    const w = wave([boon('warm_cache')], [{ curseId: 'cache_stampede', tier: 2, targetNodeId: 'cache', since: 2 }]);
    const p = wave([], [{ curseId: 'cache_stampede', tier: 2, targetNodeId: 'cache', since: 2 }]);
    const struck = (x: typeof w) => x.segments.find((s) => s.active.includes('cache_stampede'))!;
    expect(struck(w).hottestPct).toBe(struck(p).hottestPct);
  });

  it('Feature flag: the load of every stretch ×0.87', () => {
    const curses: ActiveCurse[] = [{ curseId: 'traffic_surge', tier: 1, targetNodeId: null, since: 2 }];
    const w = wave([boon('feature_flag')], curses);
    const p = wave([], curses);
    w.segments.forEach((s, i) => expect(s.ingressRps).toBe(Math.round(p.segments[i]!.ingressRps * 0.87)));
  });

  it('Canary: the first strike of the wave hits a quarter as hard', () => {
    const curses: ActiveCurse[] = [{ curseId: 'traffic_surge', tier: 2, targetNodeId: null, since: 2 }];
    const w = wave([boon('canary')], curses);
    const struck = w.segments.find((s) => s.active.includes('traffic_surge'))!;
    expect(struck.ingressRps).toBe(Math.round(3050 * 1.25));
  });

  it('Circuit breaker: gateway retries capped at 1 even under a retry storm', () => {
    const { out } = stretchOf([boon('circuit_breaker_boon')]);
    expect(out.extraRelics).toEqual(['circuit_breaker']);
  });

  it('Runbook: strikes last 12 s instead of 20 s', () => {
    const curses: ActiveCurse[] = [{ curseId: 'traffic_surge', tier: 1, targetNodeId: null, since: 2 }];
    const w = wave([boon('runbook')], curses);
    expect(w.segments.filter((s) => s.active.includes('traffic_surge')).reduce((t, s) => t + s.t1 - s.t0, 0)).toBe(12);
  });

  it('Post-mortem: the strongest curse acts one tier lower; at tier I a danger ≤ 2 curse is suspended', () => {
    const curses: ActiveCurse[] = [{ curseId: 'traffic_surge', tier: 2, targetNodeId: null, since: 2 }, { curseId: 'bad_peering', tier: 1, targetNodeId: null, since: 2 }];
    expect(postmortemTarget(curses)).toBe('traffic_surge');
    const w = wave([boon('postmortem', { target: 'traffic_surge' })], curses);
    expect(w.segments.find((s) => s.active.includes('traffic_surge'))!.ingressRps).toBe(Math.round(3050 * 1.5));
    expect(w.dangerSum).toBe(2 * 1 + 1 * 1);
    const one = wave([boon('postmortem', { target: 'bad_peering' })], [{ curseId: 'bad_peering', tier: 1, targetNodeId: null, since: 2 }]);
    expect(one.segments.every((s) => !s.active.includes('bad_peering'))).toBe(true);
    expect(postmortemTarget([{ curseId: 'az_outage', tier: 3 }])).toBeNull();
  });

  it('Pair programming: errors from curses ×0.67', () => {
    expect(stretchOf([boon('pair_programming')]).out.curseErrorScale).toBe(0.67);
    const curses: ActiveCurse[] = [{ curseId: 'disk_corruption', tier: 3, targetNodeId: 'sql', since: 2 }];
    expect(wave([boon('pair_programming')], curses).budgetUsedPct).toBeLessThan(wave([], curses).budgetUsedPct);
  });

  it('Staff de plantão: +40 % on its node, and boon capacity never passes ×1.45 on one node', () => {
    expect(stretchOf([boon('staff_oncall', { target: 'sql' })]).out.extraChaos![0]!.capacityMultiplierByNode).toEqual({ sql: 1.4 });
    expect(stretchOf([boon('staff_oncall', { target: 'app' }), boon('coffee')]).out.extraChaos![0]!.capacityMultiplierByNode.app).toBe(1.45);
  });

  it('intensity scales the effect (75 % of Café is ×1.1125) and the load never drops below ×0.80', () => {
    expect(stretchOf([boon('coffee', {}, 75)]).out.extraChaos![0]!.capacityMultiplierByNode.app).toBeCloseTo(1.1125, 10);
    expect(stretchOf([boon('feature_flag')]).out.extraChaos![0]!.ingressMultiplier).toBeGreaterThanOrEqual(0.8);
  });

  it('capacity multipliers above 1 work in the engine', () => {
    const g0 = waveGraph(G, 3050, R.slo, R);
    const fx = stretchOf([boon('staff_oncall', { target: 'app' })]).out.extraChaos![0]!;
    expect(evaluateSimulation(g0, fx).runtime.app!.capacityRps).toBeCloseTo(evaluateSimulation(g0).runtime.app!.capacityRps * 1.4, -1);
  });

  it('Instâncias spot: sized compute with a spare replica costs 60 % less and always runs one instance short', () => {
    const { hooks, g0, out } = stretchOf([boon('spot_instances', { until: null })]);
    expect(out.extraChaos![0]!.capacityMultiplierByNode).toEqual({ app: 2 / 3 });
    const base = evaluateSimulation(g0);
    const after = hooks.costByNode!(g0, base.costByNode!, base);
    expect(after.app).toBeCloseTo(base.costByNode!.app! * 0.4, 6);
    expect(after.sql).toBe(base.costByNode!.sql);
    expect(after.w).toBe(base.costByNode!.w);
    const p = wave([]);
    const spot = wave([boon('spot_instances', { until: null })]);
    expect(spot.costUsd).toBeLessThan(p.costUsd);
    expect(spot.availabilityMin).toBeLessThanOrEqual(p.availabilityMin);
  });

  it('Créditos de nuvem raise the ceiling 12 %', () => {
    expect(wave([boon('cloud_credits')]).capUsd).toBe(Math.round(wave([]).capUsd * 1.12));
  });

  it('acts only on its waves', () => {
    const p = wave([]);
    expect(wave([boon('spot_instances', { from: 5, until: null })]).costUsd).toBe(p.costUsd);
    expect(wave([boon('coffee', { from: 2, until: 3 })])).toEqual(p);
  });

  it('Sexta sem deploy keeps danger × tier ≥ 4 out of the next crossroads', () => {
    const base: OfferState = { seed: 1, round: 6, curses: [{ curseId: 'traffic_surge', tier: 1, targetNodeId: null, since: 2 }], relics: [], bonusCapUsd: 0, integrity: { value: 100, max: 100 }, unlocked: [...R.startUnlocked], offerHistory: [], lastPurseUse: 0.5, frozen: false, rerolls: 0 };
    const open = eligibleCurses(base, assess(G, base, R), R);
    expect(open.some((c) => c.def.danger * c.tier >= 4)).toBe(true);
    const frozen = { ...base, frozen: true };
    expect(eligibleCurses(frozen, assess(G, frozen, R), R).every((c) => c.def.danger * c.tier < 4)).toBe(true);
  });

  it('never changes the drawing it receives', () => {
    const before = JSON.stringify(G);
    const all: ActiveBoon[] = (['coffee', 'pre_scale', 'autoscaling', 'backpressure', 'right_index', 'warm_cache', 'feature_flag', 'canary', 'circuit_breaker_boon', 'runbook', 'pair_programming', 'spot_instances', 'cloud_credits'] as BoonId[]).map((id) => boon(id));
    wave([...all, boon('staff_oncall', { target: 'sql' }), boon('postmortem', { target: 'retry_storm' })], [{ curseId: 'retry_storm', tier: 2, targetNodeId: null, since: 2 }, { curseId: 'cache_stampede', tier: 1, targetNodeId: 'cache', since: 2 }]);
    expect(JSON.stringify(G)).toBe(before);
  });
});
