import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import type { ReqCoverageItem } from '../schema/judge';
import type { MissionWorkload } from '../missions/types';
import { cacheFor } from '../simulation/cache-fixture';
import { analyzeRequirementCoverage, classifyRequirement, throughputTarget } from './requirement-coverage';

/** Classic shortener requirements (pre-v2 suggestions), kept as classifier fixtures. */
const SHORTENER_REQS = {
  functional: [
    'Usuário pode encurtar uma URL longa em um link curto único',
    'Usuário é redirecionado para a URL original ao acessar o link curto (HTTP 302)',
    'Sistema impede colisão de códigos curtos para URLs diferentes',
  ],
  nonFunctional: [
    'Redirect responde em menos de 100 ms no percentil 99',
    'Sistema suporta 1.000 escritas/s e 100.000 leituras/s em pico',
    'Disponibilidade de 99,9% para operações de leitura',
  ],
};

function node(
  id: string,
  type: ComponentType,
  extra: Partial<ComponentNode> = {},
): ComponentNode {
  return {
    id,
    type,
    label: id,
    position: { x: 0, y: 0 },
    ...extra,
  };
}

function graph(nodes: ComponentNode[], edges: [string, string][]): ArchitectureGraph {
  return {
    nodes,
    edges: edges.map(([from, to], index) => ({
      id: `e${index}`,
      from,
      to,
      direction: 'forward' as const,
    })),
  };
}

/** Production-shaped shortener graph: clients → edge → LB → app → cache → sql. */
function shortenerGraph(
  options: {
    hitRate?: number;
    appReplicas?: number;
    lbReplicas?: number;
    replicationFactor?: number;
    partitionKey?: string;
    withCache?: boolean;
    rps?: number;
  } = {},
): ArchitectureGraph {
  const {
    hitRate = 95,
    appReplicas = 5,
    lbReplicas = 2,
    replicationFactor = 2,
    partitionKey = 'slug',
    withCache = true,
    rps,
  } = options;

  const nodes: ComponentNode[] = [
    node('web', 'client_web'),
    node('gw', 'api_gateway', { replicas: 2 }),
    node('lb', 'load_balancer', { replicas: lbReplicas }),
    node('app', 'app_server', { replicas: appReplicas }),
    node('db', 'sql_db', {
      config: {
        kind: 'sql_db',
        shardCount: 1,
        partitioningStrategy: 'hash',
        partitionKey,
        keySkew: 0,
        accessPattern: 'read_write',
        topologyRole: 'primary',
        replicationFactor,
        consistency: 'strong',
      },
    }),
  ];
  const edges: [string, string][] = [
    ['web', 'gw'],
    ['gw', 'lb'],
    ['lb', 'app'],
  ];

  if (withCache) {
    nodes.push(
      node('cache', 'cache_redis', {
        replicas: 2,
        config: { kind: 'cache', hitRate: 0, eviction: 'lru', ...cacheFor(hitRate) },
      }),
    );
    edges.push(['app', 'cache'], ['cache', 'db']);
  } else {
    edges.push(['app', 'db']);
  }

  const out = graph(nodes, edges);
  return rps ? { ...out, simulation: { running: false, speed: 1, traffic: 1, readRatio: 90, rps } } : out;
}

function statusOf(items: ReqCoverageItem[], requirement: string): ReqCoverageItem['status'] {
  const found = items.find((item) => item.requirement === requirement);
  if (!found) {
    throw new Error(`requirement not found: ${requirement}`);
  }
  return found.status;
}

function coverage(
  graphInput: ArchitectureGraph,
  requirements = SHORTENER_REQS,
  locale: 'pt-BR' | 'en' = 'pt-BR',
  workload?: MissionWorkload,
): ReqCoverageItem[] {
  return analyzeRequirementCoverage({ requirements, graph: graphInput, locale, ...(workload ? { workload } : {}) });
}

function itemOf(items: ReqCoverageItem[], requirement: string): ReqCoverageItem {
  return items.find((item) => item.requirement === requirement)!;
}

describe('classifyRequirement', () => {
  it('maps the URL shortener suggested requirements to capabilities', () => {
    expect(classifyRequirement(SHORTENER_REQS.functional[0]!)).toEqual(
      expect.arrayContaining(['write_path', 'uniqueness']),
    );
    expect(classifyRequirement(SHORTENER_REQS.functional[1]!)).toContain('read_path');
    expect(classifyRequirement(SHORTENER_REQS.functional[2]!)).toContain('uniqueness');
    expect(classifyRequirement(SHORTENER_REQS.nonFunctional[0]!)).toContain('latency');
    expect(classifyRequirement(SHORTENER_REQS.nonFunctional[1]!)).toContain('throughput');
    expect(classifyRequirement(SHORTENER_REQS.nonFunctional[2]!)).toContain('availability');
  });

  it('is case and accent insensitive', () => {
    expect(classifyRequirement('SISTEMA IMPEDE COLISÃO DE CÓDIGOS')).toContain('uniqueness');
    expect(classifyRequirement('sistema impede colisao de codigos')).toContain('uniqueness');
  });

  it('returns no capability for unrelated text', () => {
    expect(classifyRequirement('Interface deve agradar o time de marketing')).toEqual([]);
  });
});

describe('analyzeRequirementCoverage — functional paths (RC-01)', () => {
  it('covers write and read requirements on a full shortener graph', () => {
    const items = coverage(shortenerGraph());

    expect(items).toHaveLength(6);
    expect(statusOf(items, SHORTENER_REQS.functional[0]!)).toBe('covered');
    expect(statusOf(items, SHORTENER_REQS.functional[1]!)).toBe('covered');
    expect(statusOf(items, SHORTENER_REQS.functional[2]!)).toBe('covered');
  });

  it('downgrades the redirect requirement to partial when no cache sits before the DB', () => {
    const items = coverage(shortenerGraph({ withCache: false }));

    expect(statusOf(items, SHORTENER_REQS.functional[1]!)).toBe('partial');
    expect(statusOf(items, SHORTENER_REQS.functional[0]!)).toBe('covered');
  });

  it('marks write and read missing when no store is reachable from a client', () => {
    const items = coverage(
      graph([node('web', 'client_web'), node('app', 'app_server')], [['web', 'app']]),
    );

    expect(statusOf(items, SHORTENER_REQS.functional[0]!)).toBe('missing');
    expect(statusOf(items, SHORTENER_REQS.functional[1]!)).toBe('missing');
  });

  it('covers neither write nor read when the store is present but disconnected', () => {
    const items = coverage(
      graph(
        [node('web', 'client_web'), node('app', 'app_server'), node('db', 'sql_db')],
        [['web', 'app']],
      ),
    );

    expect(statusOf(items, SHORTENER_REQS.functional[0]!)).toBe('missing');
    expect(statusOf(items, SHORTENER_REQS.functional[1]!)).toBe('missing');
  });

  it('flags an unclassifiable requirement as partial and says it was not verifiable', () => {
    const items = coverage(shortenerGraph(), {
      functional: ['Interface deve agradar o time de marketing'],
      nonFunctional: [],
    });

    expect(items[0]!.status).toBe('partial');
    expect(items[0]!.explanation).toContain('não foi possível verificar');
  });

  it('explains in the requested locale', () => {
    const [pt] = coverage(shortenerGraph(), SHORTENER_REQS, 'pt-BR');
    const [en] = coverage(shortenerGraph(), SHORTENER_REQS, 'en');

    expect(pt!.explanation).toContain('grafo enviado');
    expect(en!.explanation).toContain('submitted graph');
  });
});

describe('analyzeRequirementCoverage — measured NFRs (RC-02, AD-070 emenda)', () => {
  const LATENCY = SHORTENER_REQS.nonFunctional[0]!;
  const AVAILABILITY = SHORTENER_REQS.nonFunctional[2]!;
  const PEAK = 'Sistema aguenta 5.000 RPS em pico';
  const overloaded = () => shortenerGraph({ appReplicas: 1, rps: 5000 });

  it('reads the rates a requirement states, summing reads and writes', () => {
    expect(throughputTarget(SHORTENER_REQS.nonFunctional[1]!)).toBe(101_000);
    expect(throughputTarget('Aguenta 2M msgs/s no pico')).toBe(2_000_000);
    expect(throughputTarget('Sistema rápido')).toBeNull();
  });

  it('covers latency when the simulated p99 is within the number and shows both numbers', () => {
    const item = itemOf(coverage(shortenerGraph()), LATENCY);
    expect(item.status).toBe('covered');
    expect(item.explanation).toMatch(/^p99 simulado \d+ ms ≤ 100 ms na carga simulada\.$/);
  });

  it('is partial within twice the target and missing beyond it', () => {
    expect(statusOf(coverage(shortenerGraph(), { functional: [], nonFunctional: ['Redirect p99 em 40 ms'] }), 'Redirect p99 em 40 ms')).toBe('partial');
    expect(statusOf(coverage(overloaded()), LATENCY)).toBe('missing');
  });

  it('does not reward a cache for its own sake: no cache, p99 within target, still covered', () => {
    expect(statusOf(coverage(shortenerGraph({ withCache: false })), LATENCY)).toBe('covered');
  });

  it('uses a default target when the requirement has no number and says so', () => {
    const item = coverage(shortenerGraph(), { functional: [], nonFunctional: ['Latência baixa'] }, 'en')[0]!;
    expect(item.status).toBe('covered');
    expect(item.explanation).toContain('no number in the requirement: target 200 ms');
  });

  it('measures at the mission load when one is given', () => {
    const workload: MissionWorkload = { totalRps: 5000, readRatio: 90 };
    const graphAtLowLoad = shortenerGraph({ appReplicas: 1 });
    expect(statusOf(coverage(graphAtLowLoad), LATENCY)).toBe('covered');
    const atMission = itemOf(coverage(graphAtLowLoad, SHORTENER_REQS, 'pt-BR', workload), LATENCY);
    expect(atMission.status).toBe('missing');
    expect(atMission.explanation).toContain('na carga da missão');
  });

  it('covers throughput by simulated capacity against the stated rate, naming the bottleneck', () => {
    const covered = itemOf(coverage(shortenerGraph(), { functional: [], nonFunctional: [PEAK] }), PEAK);
    expect(covered.status).toBe('covered');
    expect(covered.explanation).toMatch(/^Capacidade simulada [\d.]+ RPS, gargalo: \w+ ≥ 5\.000 RPS\.$/);
    expect(statusOf(coverage(shortenerGraph({ hitRate: 50 }), { functional: [], nonFunctional: [PEAK] }), PEAK)).toBe('partial');
    expect(statusOf(coverage(shortenerGraph({ appReplicas: 1 }), { functional: [], nonFunctional: [PEAK] }), PEAK)).toBe('missing');
    expect(statusOf(coverage(shortenerGraph()), SHORTENER_REQS.nonFunctional[1]!)).toBe('missing');
  });

  it('covers availability by the simulated number, not by counting replicas', () => {
    const item = itemOf(coverage(shortenerGraph()), AVAILABILITY);
    expect(item.status).toBe('covered');
    expect(item.explanation).toMatch(/^Disponibilidade simulada [\d,]+\u00a0% ≥ 99,9\u00a0%/);
    expect(statusOf(coverage(shortenerGraph(), { functional: [], nonFunctional: ['Disponibilidade de 99,99%'] }), 'Disponibilidade de 99,99%')).toBe('partial');
    expect(statusOf(coverage(overloaded()), AVAILABILITY)).toBe('missing');
  });

  it('keeps the read path partial when the cache sits off it', () => {
    const items = coverage(
      graph(
        [
          node('web', 'client_web'),
          node('app', 'app_server', { replicas: 3 }),
          node('cache', 'cache_redis', { config: { kind: 'cache', hitRate: 0, eviction: 'lru', ...cacheFor(99) } }),
          node('db', 'sql_db'),
        ],
        [
          ['web', 'app'],
          ['app', 'cache'],
          ['app', 'db'],
        ],
      ),
    );
    expect(statusOf(items, SHORTENER_REQS.functional[1]!)).toBe('partial');
  });

  it('covers uniqueness via partition key or code-strategy note, partial with a bare store', () => {
    const uniquenessReq = SHORTENER_REQS.functional[2]!;

    expect(statusOf(coverage(shortenerGraph({ partitionKey: 'slug' })), uniquenessReq)).toBe(
      'covered',
    );

    const noSignal = coverage(
      graph(
        [
          node('web', 'client_web'),
          node('app', 'app_server', { replicas: 2 }),
          node('db', 'sql_db', { label: 'Banco' }),
        ],
        [
          ['web', 'app'],
          ['app', 'db'],
        ],
      ),
    );
    expect(statusOf(noSignal, uniquenessReq)).toBe('partial');

    const defaultPartitioningOnly = coverage(
      graph(
        [
          node('web', 'client_web'),
          node('app', 'app_server'),
          node('db', 'sql_db', {
            label: 'Store',
            config: {
              kind: 'sql_db',
              shardCount: 4,
              partitioningStrategy: 'hash',
              keySkew: 0,
              accessPattern: 'read_write',
              topologyRole: 'primary',
              replicationFactor: 1,
              consistency: 'strong',
            },
          }),
        ],
        [
          ['web', 'app'],
          ['app', 'db'],
        ],
      ),
    );
    expect(statusOf(defaultPartitioningOnly, uniquenessReq)).toBe('partial');

    const noteSignal = coverage(
      graph(
        [
          node('web', 'client_web'),
          node('app', 'app_server'),
          node('db', 'sql_db', { label: 'Banco', implementationNotes: 'slug Base62 com unique index' }),
        ],
        [
          ['web', 'app'],
          ['app', 'db'],
        ],
      ),
    );
    expect(statusOf(noteSignal, uniquenessReq)).toBe('covered');
  });
});

describe('analyzeRequirementCoverage — edge cases (RC-05)', () => {
  it('marks everything missing on an empty graph', () => {
    const items = coverage({ nodes: [], edges: [] });

    expect(items).toHaveLength(6);
    expect(items.map((item) => item.status)).toEqual(Array(6).fill('missing'));
  });

  it('returns an empty list when nothing was declared', () => {
    expect(coverage(shortenerGraph(), { functional: [], nonFunctional: [] })).toEqual([]);
  });

  it('returns one entry per declaration when a requirement text repeats', () => {
    const items = coverage(shortenerGraph(), {
      functional: ['Usuário pode encurtar uma URL longa em um link curto único'],
      nonFunctional: ['Usuário pode encurtar uma URL longa em um link curto único'],
    });

    expect(items).toHaveLength(2);
    expect(items.map((item) => item.type)).toEqual(['functional', 'nonFunctional']);
  });

  it('falls back to component presence without a client, but has nothing to measure for NFRs', () => {
    const items = coverage(
      graph(
        [
          node('app', 'app_server', { replicas: 2 }),
          node('cache', 'cache_redis', {
            config: { kind: 'cache', hitRate: 0, eviction: 'lru', ...cacheFor(95) },
          }),
          node('db', 'sql_db', { implementationNotes: 'base62 slug' }),
        ],
        [
          ['app', 'cache'],
          ['cache', 'db'],
        ],
      ),
    );

    expect(statusOf(items, SHORTENER_REQS.functional[0]!)).toBe('covered');
    expect(statusOf(items, SHORTENER_REQS.nonFunctional[0]!)).toBe('missing');
    expect(itemOf(items, SHORTENER_REQS.nonFunctional[0]!).explanation).toContain('Nada pra medir');
  });

  it('covers the write path when the store is linked by a bidirectional edge', () => {
    const items = analyzeRequirementCoverage({
      requirements: { functional: ['Usuário pode encurtar uma URL longa'], nonFunctional: [] },
      locale: 'pt-BR',
      graph: {
        nodes: [node('web', 'client_web'), node('app', 'app_server'), node('db', 'sql_db')],
        edges: [
          { id: 'e0', from: 'web', to: 'app', direction: 'forward' },
          { id: 'e1', from: 'db', to: 'app', direction: 'bidirectional' },
        ],
      },
    });

    expect(statusOf(items, 'Usuário pode encurtar uma URL longa')).toBe('covered');
  });
});
