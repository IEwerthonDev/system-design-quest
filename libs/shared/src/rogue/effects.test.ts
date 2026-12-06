import { describe, expect, it } from 'vitest';
import { normalizeGraph } from '../schema/normalize-graph';
import { capacityOf } from '../simulation/node-capacity';
import { evaluateSimulation } from '../simulation/evaluate-simulation';
import { CURSES, getCurse, type CurseId, type Tier } from './curses';
import { curseCapMultiplier, effectiveSlo, relicCostByNode, resolveStretch, type CurseInstance } from './effects';
import type { RelicId } from './relics';
import { ROGUE_RULES_V2 } from './rules';
import { drawing } from './test-graphs';
import { strikeLength } from './wave';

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

  it('replica_lag cuts the read capacity of a factor-3 SQL to one third and leaves writes alone', () => {
    const out = resolveStretch(EDGE, { curses: [inst('replica_lag', 'sql')], relics: relicSet() });
    const before = capacityOf(EDGE.nodes.find((n) => n.id === 'sql')!);
    const after = capacityOf(out.graph.nodes.find((n) => n.id === 'sql')!);
    expect(after.readRps).toBeCloseTo(before.readRps / 3, 6);
    expect(after.writeRps).toBe(before.writeRps);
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

  it('Disjuntor: gateway retries capped at 1 even under a retry storm, flaky link halved', () => {
    const out = resolveStretch(QUEUED, { curses: [inst('retry_storm'), inst('flaky_link', 'app')], relics: relicSet('circuit_breaker') });
    expect(out.graph.nodes.find((n) => n.id === 'gw')!.config).toMatchObject({ retryMax: 1 });
    expect(out.chaos.errorRateByNode.app).toBeCloseTo(0.1, 10);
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
