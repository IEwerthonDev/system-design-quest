import { describe, expect, it } from 'vitest';
import { normalizeGraph } from '../schema/normalize-graph';
import { capacityOf } from '../simulation/node-capacity';
import { evaluateSimulation } from '../simulation/evaluate-simulation';
import { CURSES, getCurse, type CurseId, type Tier } from './curses';
import { curseCapMultiplier, effectiveSlo, relicCostByNode, resolveStretch, type ActiveCurse, type CurseInstance } from './effects';
import type { RelicId } from './relics';
import { ROGUE_RULES_V2 } from './rules';
import { drawing } from './test-graphs';
import { runWave, strikeLength } from './wave';

function inst(id: CurseId, targetId: string | null = null, tier: Tier = 2, scale = 1): CurseInstance {
  return { def: getCurse(id)!, tier, targetId, scale, third: 0 };
}

const relicSet = (...ids: RelicId[]) => new Set<RelicId>(ids);

const EDGE = normalizeGraph(
  drawing(
    [['client', 'client_web'], ['cdn', 'cdn', 1, { kind: 'cdn', hitRate: 80, ttlSeconds: 3600, edgeRegions: 3 }], ['lb', 'load_balancer'], ['app', 'app_server', 3], ['cache', 'cache_redis', 1, { kind: 'cache', hitRate: 90, eviction: 'lru', maxMemoryGb: 4 }], ['sql', 'sql_db', 1, { kind: 'sql_db', replicationFactor: 3, shardCount: 1 }]],
    ['client>cdn', 'cdn>lb', 'lb>app', 'app>cache', 'app>sql'],
  ),
);

const QUEUED = normalizeGraph(
  drawing(
    [['client', 'client_web'], ['gw', 'api_gateway'], ['app', 'app_server', 2], ['mq', 'message_queue'], ['w', 'worker', 2, { kind: 'worker', concurrency: 8, dlq: false }], ['fn', 'serverless'], ['sql', 'sql_db', 1, { kind: 'sql_db', replicationFactor: 2, shardCount: 1 }]],
    ['client>gw', 'gw>app', 'gw>fn', 'app>mq', 'mq>w', 'w>sql', 'app>sql'],
  ),
);

function hit(g: ReturnType<typeof normalizeGraph>, id: string): number {
  const c = g.nodes.find((n) => n.id === id)!.config!;
  return c.kind === 'cache' || c.kind === 'cdn' ? c.hitRate : NaN;
}

describe('curse effects in the engine', () => {
  it('cache_stampede empties only the target cache; the CDN keeps its hit rate', () => {
    const out = resolveStretch(EDGE, { curses: [inst('cache_stampede', 'cache')], relics: relicSet() });
    expect(hit(out.graph, 'cache')).toBe(0);
    expect(hit(out.graph, 'cdn')).toBe(hit(EDGE, 'cdn'));
    const ev = evaluateSimulation(out.graph, out.chaos);
    expect(ev.runtime.sql!.utilization).toBeGreaterThan(evaluateSimulation(EDGE).runtime.sql!.utilization);
  });

  it('healthcheck_off with an instance crash on 3 replicas fails 1/3 at the target', () => {
    const out = resolveStretch(EDGE, { curses: [inst('healthcheck_off'), inst('crash_compute', 'app', 1)], relics: relicSet() });
    expect(out.chaos.errorRateByNode.app).toBeCloseTo(1 / 3, 10);
    expect(out.chaos.capacityMultiplierByNode.app).toBeCloseTo(2 / 3, 10);
    const alone = resolveStretch(EDGE, { curses: [inst('crash_compute', 'app', 1)], relics: relicSet() });
    expect(alone.chaos.errorRateByNode.app).toBeUndefined();
  });

  it('poison_message uses the mitigation when the worker has a DLQ', () => {
    const open = resolveStretch(QUEUED, { curses: [inst('poison_message', 'w')], relics: relicSet() });
    expect(open.chaos.errorRateByNode.w).toBeCloseTo(0.1, 10);
    const withDlq = normalizeGraph({ ...QUEUED, nodes: QUEUED.nodes.map((n) => (n.id === 'w' ? { ...n, config: { kind: 'worker' as const, concurrency: 8, dlq: true } } : n)) });
    const closed = resolveStretch(withDlq, { curses: [inst('poison_message', 'w')], relics: relicSet() });
    expect(closed.chaos.errorRateByNode.w).toBeCloseTo(0.005, 10);
    expect(closed.chaos.capacityMultiplierByNode.w).toBeUndefined();
  });

  it('scales by tier: Viralizou ×1.5 / ×2 / ×3 and the business curses tighten SLO and ceiling', () => {
    expect([1, 2, 3].map((t) => resolveStretch(EDGE, { curses: [inst('traffic_surge', null, t as Tier)], relics: relicSet() }).chaos.ingressMultiplier)).toEqual([1.5, 2, 3]);
    expect(effectiveSlo({ availability: 99.5, p99Ms: 300 }, [inst('sla_contract', null, 1), inst('latency_slo', null, 3)])).toEqual({ availability: 99.9, p99Ms: 100 });
    expect(curseCapMultiplier([inst('cfo_audit', null, 2)])).toBe(0.85);
  });

  it('never changes the drawing it receives', () => {
    for (const g of [EDGE, QUEUED]) {
      const before = JSON.stringify(g);
      for (const c of CURSES) {
        const target = g.nodes.find((n) => n.type !== 'client_web')!.id;
        for (const tier of [1, 2, 3] as Tier[]) resolveStretch(g, { curses: [inst(c.id, target, tier)], relics: relicSet('coalescing', 'circuit_breaker', 'dlq_talisman', 'edge_amulet') });
      }
      expect(JSON.stringify(g)).toBe(before);
    }
  });
});

describe('relic effects', () => {
  it('Sentinela de saúde: immune to health check off and crashes behind a balancer fail half', () => {
    const noCheck = normalizeGraph({ ...EDGE, nodes: EDGE.nodes.map((n) => (n.id === 'lb' ? { ...n, config: { kind: 'lb' as const, algorithm: 'round_robin' as const, healthCheck: false } } : n)) });
    const out = resolveStretch(noCheck, { curses: [inst('crash_compute', 'app', 1)], relics: relicSet('health_ward') });
    expect(out.chaos.errorRateByNode.app).toBeCloseTo(1 / 6, 10);
    const ward = resolveStretch(EDGE, { curses: [inst('healthcheck_off')], relics: relicSet('health_ward') });
    expect(ward.graph.nodes.find((n) => n.id === 'lb')!.config).toMatchObject({ healthCheck: true });
  });

  it('Anel de autoscaling: +20 % capacity on compute nodes only', () => {
    const out = resolveStretch(EDGE, { curses: [], relics: relicSet('autoscaler') });
    expect(out.chaos.capacityMultiplierByNode).toEqual({ app: 1.2 });
    expect(evaluateSimulation(out.graph, out.chaos).runtime.app!.capacityRps).toBeCloseTo(evaluateSimulation(EDGE).runtime.app!.capacityRps * 1.2, -1);
  });

  it('Coalescência: stampede and purge leave the hit rate at 50 %', () => {
    const out = resolveStretch(EDGE, { curses: [inst('cache_stampede', 'cache'), inst('cdn_purge', 'cdn')], relics: relicSet('coalescing') });
    expect(hit(out.graph, 'cache')).toBe(50);
    expect(hit(out.graph, 'cdn')).toBe(50);
  });

  it('Instâncias reservadas and Pergaminho da réplica discount the per-node cost', () => {
    const cost = evaluateSimulation(QUEUED).costByNode!;
    const out = relicCostByNode(QUEUED, cost, relicSet('reserved', 'replica_scroll'));
    expect(out.app).toBeCloseTo(cost.app! * 0.7, 6);
    expect(out.w).toBe(cost.w);
    expect(out.fn).toBe(cost.fn);
    expect(out.sql).toBeCloseTo(cost.sql! / 2, 6);
  });

  it('Pool aquecido: immune to cold start and serverless 20 % faster', () => {
    const out = resolveStretch(QUEUED, { curses: [inst('cold_start', 'fn')], relics: relicSet('warm_pool') });
    expect(out.chaos.serviceMultiplierByNode.fn).toBe(0.8);
  });

  it('Disjuntor: fails fast (1 retry within a 10 % budget, even under a retry storm) and turns no failure into a success without a fallback', () => {
    const out = resolveStretch(QUEUED, { curses: [inst('retry_storm'), inst('flaky_link', 'app')], relics: relicSet('circuit_breaker') });
    expect(out.graph.nodes.find((n) => n.id === 'gw')!.config).toMatchObject({ retryMax: 1, retryBudgetPct: 10 });
    expect(out.chaos.errorRateByNode.app).toBeCloseTo(0.2, 10);
    expect(out.chaos.errorRateByNode.app).toBe(resolveStretch(QUEUED, { curses: [inst('flaky_link', 'app')], relics: relicSet() }).chaos.errorRateByNode.app);
  });

  it('Disjuntor with a fallback cache: reads the cache holds succeed, writes fail exactly as before', () => {
    const plain = resolveStretch(EDGE, { curses: [inst('flaky_link', 'app')], relics: relicSet() }).chaos;
    const broken = resolveStretch(EDGE, { curses: [inst('flaky_link', 'app')], relics: relicSet('circuit_breaker') }).chaos;
    const h = hit(EDGE, 'cache') / 100;
    expect(broken.errorRateByNode.app).toBeCloseTo(0.2 * (1 - h), 10);
    const writeFailure = 1 - (1 - broken.errorRateByNode.app!) * (1 - broken.writeErrorRateByNode.app!);
    expect(writeFailure).toBeCloseTo(plain.errorRateByNode.app!, 10);
  });

  it('a retry storm keeps its retries without the breaker', () => {
    const storm = resolveStretch(QUEUED, { curses: [inst('retry_storm')], relics: relicSet() });
    expect(storm.graph.nodes.find((n) => n.id === 'gw')!.config).toMatchObject({ retryMax: 3 });
  });

  it('Amuleto da borda: CDN +5 pp and extra network delay halved with a CDN', () => {
    const out = resolveStretch(EDGE, { curses: [inst('bad_peering', null, 1)], relics: relicSet('edge_amulet') });
    expect(hit(out.graph, 'cdn')).toBe(Math.min(100, hit(EDGE, 'cdn') + 5));
    expect(out.chaos.extraRttMs).toBe(40);
  });

  it('Talismã da DLQ: workers behave as with a DLQ', () => {
    const out = resolveStretch(QUEUED, { curses: [inst('poison_message', 'w')], relics: relicSet('dlq_talisman') });
    expect(out.graph.nodes.find((n) => n.id === 'w')!.config).toMatchObject({ dlq: true });
    expect(out.chaos.errorRateByNode.w).toBeCloseTo(0.005, 10);
  });

  it('Selo multi-AZ: in a zone outage, a node with 2 replicas keeps 2/3', () => {
    const plain = resolveStretch(QUEUED, { curses: [inst('az_outage')], relics: relicSet() });
    const sigil = resolveStretch(QUEUED, { curses: [inst('az_outage')], relics: relicSet('multi_az_sigil') });
    expect(plain.chaos.capacityMultiplierByNode.app).toBe(0.5);
    expect(sigil.chaos.capacityMultiplierByNode.app).toBeCloseTo(2 / 3, 10);
    expect(sigil.chaos.capacityMultiplierByNode.sql).toBeCloseTo(2 / 3, 10);
  });
});

describe('zone outage: always a third of a fleet in 3 zones; the tier only changes how long', () => {
  const FLEET = normalizeGraph(
    drawing(
      [['client', 'client_web'], ['lb', 'load_balancer'], ['app', 'app_server', 6], ['auth', 'auth_service', 3], ['solo', 'microservice', 1], ['sql', 'sql_db', 1, { kind: 'sql_db', replicationFactor: 3 }]],
      ['client>lb', 'lb>app', 'app>auth', 'app>solo', 'app>sql'],
    ),
  );
  const outage = (tier: Tier) => resolveStretch(FLEET, { curses: [inst('az_outage', null, tier)], relics: relicSet() }).chaos.capacityMultiplierByNode;

  it('a fleet of 3 or 6 keeps two thirds at every tier, and a single replica is gone', () => {
    for (const tier of [1, 2, 3] as const) {
      const cap = outage(tier);
      expect(cap.app).toBeCloseTo(2 / 3, 10);
      expect(cap.auth).toBeCloseTo(2 / 3, 10);
      expect(cap.sql).toBeCloseTo(2 / 3, 10);
      expect(cap.solo).toBe(0);
      expect(cap.lb).toBeUndefined();
    }
  });

  it('tier III loses exactly what tier I loses', () => {
    expect(outage(3)).toEqual(outage(1));
  });

  it('the tier sets the duration: 10, 20 and 40 s', () => {
    const def = getCurse('az_outage')!;
    expect(def.strikeSeconds).toEqual([10, 20, 40]);
    const seconds = ([1, 2, 3] as const).map((tier) => strikeLength({ def, tier, targetId: null, scale: 1, third: 0 }, ROGUE_RULES_V2));
    expect(seconds).toEqual([10, 20, 40]);
  });
});

describe('replica lag is stale reads (consistency), never an availability error', () => {
  const withSql = (extra: object) => ({
    ...EDGE,
    nodes: EDGE.nodes.map((n) => (n.id === 'sql' ? { ...n, config: { ...n.config, replicationFactor: 3, ...extra } as typeof n.config } : n)),
  });
  const LAGGING = normalizeGraph(withSql({}));
  const RYW = normalizeGraph(withSql({ readYourWrites: true }));

  it('adds no errors: availability with the curse equals availability without it', () => {
    const out = resolveStretch(LAGGING, { curses: [inst('replica_lag', 'sql', 3)], relics: relicSet() });
    expect(out.chaos.errorRateByNode.sql).toBeUndefined();
    expect(evaluateSimulation(out.graph, out.chaos).availability).toBe(evaluateSimulation(LAGGING).availability);
  });

  it('two of three copies lag: 10 % / 25 % / 50 % of the reads on them come back stale', () => {
    const rate = (tier: Tier) => resolveStretch(LAGGING, { curses: [inst('replica_lag', 'sql', tier)], relics: relicSet() }).chaos.staleReadRateByNode.sql!;
    expect(rate(1)).toBeCloseTo((0.1 * 2) / 3, 10);
    expect(rate(2)).toBeCloseTo((0.25 * 2) / 3, 10);
    expect(rate(3)).toBeCloseTo((0.5 * 2) / 3, 10);
    const out = resolveStretch(LAGGING, { curses: [inst('replica_lag', 'sql', 3)], relics: relicSet() });
    expect(evaluateSimulation(out.graph, out.chaos).staleReadPct).toBeGreaterThan(0);
    expect(evaluateSimulation(LAGGING).staleReadPct).toBe(0);
  });

  it('read-your-writes: no stale read at all, paid with read capacity (those reads go to the primary)', () => {
    const out = resolveStretch(RYW, { curses: [inst('replica_lag', 'sql', 3)], relics: relicSet() });
    expect(out.chaos.staleReadRateByNode.sql).toBeUndefined();
    expect(evaluateSimulation(out.graph, out.chaos).staleReadPct).toBe(0);
    const before = capacityOf(RYW.nodes.find((n) => n.id === 'sql')!);
    const after = capacityOf(out.graph.nodes.find((n) => n.id === 'sql')!);
    expect(after.readRps).toBeLessThan(before.readRps);
    expect(after.writeRps).toBe(before.writeRps);
  });

  it('a wave with stale reads above 1 % is wounded by consistency, with the error budget untouched by the curse', () => {
    const state = (curses: ActiveCurse[]) => ({ seed: 5, round: 2, curses, relics: [], bonusCapUsd: 100_000 });
    const lag: ActiveCurse[] = [{ curseId: 'replica_lag', tier: 3, targetNodeId: 'sql', since: 2 }];
    const plain = (extra: object) =>
      normalizeGraph(drawing([['client', 'client_web'], ['lb', 'load_balancer'], ['app', 'app_server', 3], ['sql', 'sql_db', 1, { kind: 'sql_db', replicationFactor: 3, ...extra }]], ['client>lb', 'lb>app', 'app>sql']));
    const calm = runWave(plain({}), state([]), ROGUE_RULES_V2);
    const stale = runWave(plain({}), state(lag), ROGUE_RULES_V2);
    expect(stale.budgetUsedPct).toBe(calm.budgetUsedPct);
    expect(stale.staleReadPct).toBeGreaterThan(ROGUE_RULES_V2.consistency.staleReadSloPct);
    expect(stale.damage.stale).toBeGreaterThan(0);
    expect(stale.outcome).toBe('wounded');
    expect(stale.staleReadPct).toBeCloseTo((100 * 0.5 * 2) / 3, 0);
    const safe = runWave(plain({ readYourWrites: true }), state(lag), ROGUE_RULES_V2);
    expect(safe.staleReadPct).toBe(0);
    expect(safe.damage.stale).toBeUndefined();
  });

  it('the counter in the catalogue is read-your-writes, and the curse is not an error curse', () => {
    const def = getCurse('replica_lag')!;
    expect(def.errorEffect).toBeUndefined();
    expect(def.counterEn).toMatch(/read-your-writes/i);
  });
});

describe('memory leak: a sawtooth up to the OOM kill; the defence is memory limit + liveness + replicas', () => {
  const fleet = (replicas: number, guard: boolean) =>
    normalizeGraph(
      drawing(
        [['client', 'client_web'], ['lb', 'load_balancer'], ['app', 'app_server', replicas, { kind: 'compute', stateless: true, vcpu: 4, ...(guard ? { memoryLimit: true, livenessProbe: true } : {}) }], ['sql', 'sql_db']],
        ['client>lb', 'lb>app', 'app>sql'],
      ),
    );
  const at = (g: ReturnType<typeof fleet>, third: 0 | 1 | 2, tier: Tier = 2) =>
    resolveStretch(g, { curses: [{ ...inst('memory_leak', 'app', tier), third }], relics: relicSet() }).chaos;

  it('unguarded: healthy, then slow under GC pressure, then instances die and stay dead', () => {
    const g = fleet(6, false);
    expect(at(g, 0).capacityMultiplierByNode.app).toBeUndefined();
    expect(at(g, 1).serviceMultiplierByNode.app).toBe(2);
    expect(at(g, 1).capacityMultiplierByNode.app).toBe(0.5);
    expect(at(g, 2).capacityMultiplierByNode.app).toBeCloseTo(3 / 6, 10);
    expect(at(g, 2, 3).capacityMultiplierByNode.app).toBeCloseTo(2 / 6, 10);
  });

  it('guarded: one instance restarts at a time, 1/n lost for one third of the wave, and nothing is slow', () => {
    const g = fleet(6, true);
    expect(at(g, 0).capacityMultiplierByNode.app).toBeUndefined();
    expect(at(g, 1).capacityMultiplierByNode.app).toBeCloseTo(5 / 6, 10);
    expect(at(g, 1).serviceMultiplierByNode.app).toBeUndefined();
    expect(at(g, 2).capacityMultiplierByNode.app).toBeUndefined();
    expect(at(g, 1, 3).capacityMultiplierByNode.app).toBeCloseTo(5 / 6, 10);
  });

  it('the guard without replicas still drops everything while the only instance restarts', () => {
    expect(at(fleet(1, true), 1).capacityMultiplierByNode.app).toBe(0);
  });

  it('being stateless changes nothing about a leak', () => {
    const stateful = normalizeGraph({ ...fleet(6, false), nodes: fleet(6, false).nodes.map((n) => (n.id === 'app' ? { ...n, config: { ...n.config, stateless: false } as typeof n.config } : n)) });
    expect(at(stateful, 2).capacityMultiplierByNode.app).toBe(at(fleet(6, false), 2).capacityMultiplierByNode.app);
  });
});

describe('silent corruption: checksums + backup/PITR stop it; replication does not', () => {
  const db = (rf: number, backupPitr: boolean) =>
    normalizeGraph(drawing([['client', 'client_web'], ['app', 'app_server', 3], ['sql', 'sql_db', 1, { kind: 'sql_db', replicationFactor: rf, ...(backupPitr ? { backupPitr: true } : {}) }]], ['client>app', 'app>sql']));
  const err = (g: ReturnType<typeof db>, tier: Tier = 2) => resolveStretch(g, { curses: [inst('disk_corruption', 'sql', tier)], relics: relicSet() }).chaos.errorRateByNode.sql;

  it('three replicas fail exactly as much as one: the copies carry the corruption', () => {
    expect(err(db(3, false))).toBe(err(db(1, false)));
    expect(err(db(1, false))).toBeCloseTo(0.08, 10);
  });

  it('with checksums and backup/PITR the error drops to 0.1 %, replicated or not', () => {
    expect(err(db(1, true))).toBe(0.001);
    expect(err(db(3, true))).toBe(0.001);
  });

  it('the chaos catalogue event follows the same rule, and the protection is charged', () => {
    const hit = (g: ReturnType<typeof db>) => evaluateSimulation(g, { eventId: 'disk_corruption', targetNodeId: 'sql' }).availability;
    expect(hit(db(3, false))).toBeLessThan(93);
    expect(hit(db(1, true))).toBeGreaterThan(99);
    expect(evaluateSimulation(db(1, true)).costByNode!.sql).toBeCloseTo(evaluateSimulation(db(1, false)).costByNode!.sql! * 1.15, 6);
  });

  it('the catalogue names the right counter', () => {
    const def = getCurse('disk_corruption')!;
    expect(def.counterPt).toMatch(/checksums/i);
    expect(def.counterPt).toMatch(/PITR/);
    expect(def.counterPt).toMatch(/Replicação não ajuda/);
  });
});

describe('reconnect storm: backoff with jitter and a handshake limit, never a bigger fan-out', () => {
  const chat = (backoff: boolean, fanOutLimit = 10_000) =>
    normalizeGraph(
      drawing([['client', 'client_web'], ['ws', 'websocket_gateway', 4, { kind: 'ws', fanOutLimit, stickySessions: true, ...(backoff ? { reconnectBackoff: true } : {}) }]], ['client>ws']),
    );
  const cap = (g: ReturnType<typeof chat>) => resolveStretch(g, { curses: [inst('reconnect_storm', 'ws')], relics: relicSet() }).chaos.capacityMultiplierByNode.ws!;

  it('without pacing the handshakes take 60 % of the gateway; with backoff and a limit, 10 %', () => {
    expect(cap(chat(false))).toBeCloseTo(0.4, 10);
    expect(cap(chat(true))).toBeCloseTo(0.9, 10);
  });

  it('a higher fan-out limit does not help', () => {
    expect(cap(chat(false, 1_000_000))).toBe(cap(chat(false, 100)));
  });

  it('the catalogue names the right counter', () => {
    const def = getCurse('reconnect_storm')!;
    expect(def.counterEn).toMatch(/backoff/i);
    expect(def.counterEn).toMatch(/jitter/i);
    expect(def.counterEn).not.toMatch(/fan-out/i);
  });
});
