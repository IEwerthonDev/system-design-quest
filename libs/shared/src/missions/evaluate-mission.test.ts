import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentConfig, ComponentNode } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { checkPredicate, evaluateMission, isProofPredicate } from './evaluate-mission';
import { getMission } from './fichas';
import type { Mission, MissionWorkload, Predicate } from './types';
import { cacheFor } from '../simulation/cache-fixture';

type NodeSpec = [id: string, type: ComponentType, extra?: { replicas?: number; config?: Partial<ComponentConfig> }];

function graph(nodes: NodeSpec[], edges: [string, string][], bidirectional: [string, string][] = []): ArchitectureGraph {
  return {
    nodes: nodes.map(([id, type, extra]): ComponentNode => ({
      id,
      type,
      label: id,
      position: { x: 0, y: 0 },
      ...(extra?.replicas ? { replicas: extra.replicas } : {}),
      ...(extra?.config ? { config: extra.config as ComponentConfig } : {}),
    })),
    edges: [
      ...edges.map(([from, to]) => ({ id: `${from}-${to}`, from, to, direction: 'forward' as const })),
      ...bidirectional.map(([from, to]) => ({ id: `${from}-${to}`, from, to, direction: 'bidirectional' as const })),
    ],
  };
}

const LOAD: MissionWorkload = { totalRps: 1000, readRatio: 90 };
const check = (g: ArchitectureGraph, p: Predicate, load = LOAD) => checkPredicate(load, g, p);

const threeTier = graph(
  [
    ['c', 'client_web'],
    ['lb', 'load_balancer'],
    ['app', 'app_server', { replicas: 2 }],
    ['cache', 'cache_redis', { config: { kind: 'cache', hitRate: 90, ...cacheFor(90) } }],
    ['db', 'sql_db'],
  ],
  [
    ['c', 'lb'],
    ['lb', 'app'],
    ['app', 'cache'],
    ['cache', 'db'],
  ],
);

describe('predicados de missão (MISSOES-V2 §7)', () => {
  it('has: conta nós de um tipo ou de um conjunto', () => {
    expect(check(threeTier, { kind: 'has', type: ['client_web', 'client_mobile'] }).ok).toBe(true);
    expect(check(threeTier, { kind: 'has', type: 'worker' }).ok).toBe(false);
    expect(check(threeTier, { kind: 'has', type: 'app_server', min: 2 }).ok).toBe(false);
  });

  it('edge: aresta direta, nos dois sentidos quando bidirecional', () => {
    expect(check(threeTier, { kind: 'edge', from: 'client_web', to: 'load_balancer' }).ok).toBe(true);
    expect(check(threeTier, { kind: 'edge', from: 'client_web', to: 'app_server' }).ok).toBe(false);
    const bi = graph([['c', 'client_web'], ['ws', 'websocket_gateway']], [], [['ws', 'c']]);
    expect(check(bi, { kind: 'edge', from: 'client_web', to: 'websocket_gateway' }).ok).toBe(true);
  });

  it('reach: existe caminho; com fluxo, só por arestas que levam aquele tipo de tráfego', () => {
    expect(check(threeTier, { kind: 'reach', from: 'client_web', to: 'sql_db' }).ok).toBe(true);
    expect(check(threeTier, { kind: 'reach', from: 'sql_db', to: 'client_web' }).ok).toBe(false);
    const async = graph(
      [['c', 'client_web'], ['app', 'app_server'], ['q', 'message_queue'], ['w', 'worker']],
      [['c', 'app'], ['app', 'q'], ['q', 'w']],
    );
    expect(check(async, { kind: 'reach', from: 'app_server', to: 'worker', flow: 'write' }).ok).toBe(true);
    expect(check(async, { kind: 'reach', from: 'app_server', to: 'worker', flow: 'read' }).ok).toBe(false);
  });

  it('via: todo caminho passa pelo nó; caminho que fura ou caminho inexistente falham', () => {
    expect(check(threeTier, { kind: 'via', from: 'client_web', to: 'app_server', through: 'load_balancer' }).ok).toBe(true);
    const bypass = graph([...threeTier.nodes.map((n): NodeSpec => [n.id, n.type])], [['c', 'lb'], ['lb', 'app'], ['c', 'app']]);
    expect(check(bypass, { kind: 'via', from: 'client_web', to: 'app_server', through: 'load_balancer' }).ok).toBe(false);
    expect(check(threeTier, { kind: 'via', from: 'client_web', to: 'worker', through: 'load_balancer' }).ok).toBe(false);
  });

  it('config: algum nó (ou todos com all) cumpre o campo', () => {
    expect(check(threeTier, { kind: 'config', type: 'cache_redis', field: 'hitRate', cmp: 'gte', value: 80 }).ok).toBe(true);
    expect(check(threeTier, { kind: 'config', type: 'cache_redis', field: 'hitRate', cmp: 'gte', value: 95 }).ok).toBe(false);
    expect(check(threeTier, { kind: 'config', type: 'cache_redis', field: 'eviction', cmp: 'eq', value: 'lru' }).ok).toBe(true);
    const two = graph(
      [['a', 'cache_redis', { config: { kind: 'cache', hitRate: 90, ...cacheFor(90) } }], ['b', 'cache_redis', { config: { kind: 'cache', hitRate: 50, ...cacheFor(50) } }]],
      [],
    );
    expect(check(two, { kind: 'config', type: 'cache_redis', field: 'hitRate', cmp: 'gte', value: 80 }).ok).toBe(true);
    expect(check(two, { kind: 'config', type: 'cache_redis', field: 'hitRate', cmp: 'gte', value: 80, all: true }).ok).toBe(false);
  });

  it('replicas: réplicas de algum nó do tipo', () => {
    expect(check(threeTier, { kind: 'replicas', type: 'app_server', cmp: 'gte', value: 2 })).toEqual({ ok: true, value: 2 });
    expect(check(threeTier, { kind: 'replicas', type: 'app_server', cmp: 'gte', value: 3 }).ok).toBe(false);
  });

  it('distinct: nós distintos do tipo, cada um ligado ao desenho', () => {
    const twoDbs = graph(
      [['app', 'app_server'], ['orders', 'sql_db'], ['pay', 'sql_db'], ['loose', 'sql_db']],
      [['app', 'orders'], ['app', 'pay']],
    );
    expect(check(twoDbs, { kind: 'distinct', type: 'sql_db', min: 2 })).toEqual({ ok: true, value: 2 });
    expect(check(twoDbs, { kind: 'distinct', type: 'sql_db', min: 3 }).ok).toBe(false);
  });

  it('noFinding: analyzeTopology não aponta o código (opcionalmente só nos tipos)', () => {
    const offPath = graph(
      [['c', 'client_web'], ['app', 'app_server'], ['cache', 'cache_redis'], ['db', 'sql_db']],
      [['c', 'app'], ['app', 'db']],
    );
    expect(check(offPath, { kind: 'noFinding', code: 'CACHE_OFF_PATH' }).ok).toBe(false);
    expect(check(threeTier, { kind: 'noFinding', code: 'CACHE_OFF_PATH' }).ok).toBe(true);
    expect(check(offPath, { kind: 'noFinding', code: 'CACHE_OFF_PATH', on: 'load_balancer' }).ok).toBe(true);
  });

  it('metric: mede o motor na carga da missão, não na do jogador', () => {
    const single = graph([['c', 'client_web'], ['app', 'app_server']], [['c', 'app']]);
    single.simulation = { running: false, speed: 1, traffic: 1, readRatio: 50, rps: 100 };
    const util = check(single, { kind: 'metric', metric: 'utilization', on: 'app_server', cmp: 'lt', value: 1 }, { totalRps: 4000, readRatio: 100 });
    expect(util.ok).toBe(false);
    expect(util.value).toBeCloseTo(2, 1);
    expect(check(single, { kind: 'metric', metric: 'capacityFactor', cmp: 'gte', value: 1 }, { totalRps: 1000, readRatio: 100 }).ok).toBe(true);
    expect(check(single, { kind: 'metric', metric: 'utilization', on: 'worker', cmp: 'lt', value: 1 }).ok).toBe(false);
  });

  it('underDisaster: aplica o evento no alvo do tipo pedido; alvo ausente falha', () => {
    const p: Predicate = { kind: 'metric', metric: 'utilization', on: 'app_server', cmp: 'lt', value: 1 };
    const single = graph([['c', 'client_web'], ['app', 'app_server', { replicas: 2 }]], [['c', 'app']]);
    const load = { totalRps: 1000, readRatio: 100 };
    expect(check(single, p, load).ok).toBe(true);
    expect(check(single, { kind: 'underDisaster', event: 'traffic_surge', magnitude: 4, then: p }, load).ok).toBe(false);
    expect(check(single, { kind: 'underDisaster', event: 'traffic_surge', magnitude: 1.5, then: p }, load).ok).toBe(true);
    expect(check(single, { kind: 'underDisaster', event: 'instance_crash', target: 'app_server', then: p }, load).ok).toBe(true);
    expect(check(single, { kind: 'underDisaster', event: 'instance_crash', target: 'cache_redis', then: p }, load).ok).toBe(false);
  });

  it('atLoad: multiplica a carga da missão', () => {
    const single = graph([['c', 'client_web'], ['app', 'app_server', { replicas: 2 }]], [['c', 'app']]);
    const p: Predicate = { kind: 'metric', metric: 'utilization', on: 'app_server', cmp: 'lt', value: 1 };
    expect(check(single, { kind: 'atLoad', multiplier: 1, then: p }, { totalRps: 3000, readRatio: 100 }).ok).toBe(true);
    expect(check(single, { kind: 'atLoad', multiplier: 10, then: p }, { totalRps: 3000, readRatio: 100 }).ok).toBe(false);
  });

  it('all / any / not combinam predicados', () => {
    const yes: Predicate = { kind: 'has', type: 'client_web' };
    const no: Predicate = { kind: 'has', type: 'worker' };
    expect(check(threeTier, { kind: 'all', of: [yes, yes] }).ok).toBe(true);
    expect(check(threeTier, { kind: 'all', of: [yes, no] }).ok).toBe(false);
    expect(check(threeTier, { kind: 'any', of: [no, yes] }).ok).toBe(true);
    expect(check(threeTier, { kind: 'any', of: [no, no] }).ok).toBe(false);
    expect(check(threeTier, { kind: 'not', of: no }).ok).toBe(true);
  });
});

const text = (pt: string, en = pt) => ({ 'pt-BR': pt, en });

function miniMission(): Mission {
  const hints = [1, 2, 3].map((level) => ({ level: level as 1 | 2 | 3, text: text('dica') })) as Mission['steps'][number]['hints'];
  const step = (id: string, check: Predicate, live = text('ok')) => ({ id, title: text(id), howToKnow: text(id), check, live: { text: live }, hints });
  const bonus = (id: string, check: Predicate) => ({ id, title: text(id), check });
  return {
    id: 'url-shortener',
    tier: 'F1',
    client: text('Escriba'),
    kind: text('Encurtador de links', 'URL shortener'),
    name: text('Atalhos do Escriba'),
    request: text('pedido'),
    teaches: { main: text('cache'), support: [] },
    estimate: [],
    workload: { totalRps: 1000, readRatio: 90 },
    objective: {
      text: text('aguentar'),
      check: { kind: 'has', type: 'client_web' },
      gauges: [{ metric: 'capacityFactor', cmp: 'gte', target: 1 }],
    },
    steps: [
      step('client', { kind: 'has', type: 'client_web' }),
      step('lb', { kind: 'via', from: 'client_web', to: 'app_server', through: 'load_balancer' }),
      { ...step('cache', { kind: 'has', type: 'cache_redis' }), live: { text: text('{node} a {value}'), metric: 'utilization', on: 'app_server' } },
    ],
    bonuses: [bonus('a', { kind: 'has', type: 'client_web' }), bonus('b', { kind: 'has', type: 'worker' }), bonus('c', { kind: 'not', of: { kind: 'has', type: 'worker' } })],
    references: [] as unknown as Mission['references'],
    pitfalls: [],
    disasters: [],
    followUps: [] as unknown as Mission['followUps'],
    unlocks: { requires: [] },
    contract: { functional: [], nonFunctional: [], decoys: [] },
    problem: {} as Mission['problem'],
  };
}

describe('evaluateMission', () => {
  it('meta atual é a primeira aberta, metas fora de ordem valem e o valor ao vivo vem do motor', () => {
    const g = graph(
      [['c', 'client_web'], ['app', 'app_server'], ['cache', 'cache_redis'], ['db', 'sql_db']],
      [['c', 'app'], ['app', 'cache'], ['cache', 'db']],
    );
    const ev = evaluateMission(miniMission(), g);
    expect(ev.steps.map((s) => s.done)).toEqual([true, false, true]);
    expect(ev.currentStepId).toBe('lb');
    expect(ev.steps[2]!.live).toBe('app a 50\u00a0%');
    expect(ev.bonuses).toEqual([
      { id: 'a', done: true },
      { id: 'b', done: false },
      { id: 'c', done: true },
    ]);
    expect(ev.gauges[0]).toMatchObject({ metric: 'capacityFactor', target: 1, ok: true });
    expect(ev.objectiveDone).toBe(true);
  });

  it('todas as metas cumpridas: currentStepId nulo; resultado igual com o mesmo grafo', () => {
    const ev = evaluateMission(miniMission(), threeTier);
    expect(ev.currentStepId).toBeNull();
    expect(evaluateMission(miniMission(), threeTier)).toBe(ev);
  });
});

describe('metas de prova (MISSOES-V2 §2.3, §5.4)', () => {
  it('meta que roda o motor é de prova; meta de forma do desenho não é', () => {
    const f1 = getMission('url-shortener')!;
    const proof = Object.fromEntries(f1.steps.map((s) => [s.id, isProofPredicate(s.check)]));
    expect(proof).toMatchObject({ client: false, door: false, hold: true });
    expect(isProofPredicate({ kind: 'atLoad', multiplier: 5, then: { kind: 'has', type: 'app_server' } })).toBe(true);
    expect(isProofPredicate({ kind: 'not', of: { kind: 'edge', from: 'app_server', to: 'sql_db' } })).toBe(false);
  });
});
