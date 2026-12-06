import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentConfig, ComponentNode } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { evaluateSimulation } from './evaluate-simulation';
import { cacheFor } from './cache-fixture';

function node(id: string, type: ComponentType, replicas = 1, config?: ComponentConfig): ComponentNode {
  return { id, type, label: id, replicas, position: { x: 0, y: 0 }, ...(config ? { config } : {}) };
}

const sim = { running: false, speed: 1, traffic: 1, readRatio: 90, rps: 1000 };
const sql: ComponentConfig = {
  kind: 'sql_db',
  shardCount: 1,
  partitioningStrategy: 'hash',
  keySkew: 0,
  accessPattern: 'read_write',
  topologyRole: 'primary',
  replicationFactor: 2,
  consistency: 'strong',
};
const cache: ComponentConfig = { kind: 'cache', hitRate: 90, eviction: 'lru', ...cacheFor(90) };

function noCache(): ArchitectureGraph {
  return {
    nodes: [node('c', 'client_web'), node('app', 'app_server', 2), node('db', 'sql_db', 1, sql)],
    edges: [
      { id: 'c-app', from: 'c', to: 'app', direction: 'forward' },
      { id: 'app-db', from: 'app', to: 'db', direction: 'forward' },
    ],
    simulation: sim,
  };
}

function seriesCache(): ArchitectureGraph {
  return {
    nodes: [node('c', 'client_web'), node('app', 'app_server', 2), node('cache', 'cache_redis', 1, cache), node('db', 'sql_db', 1, sql)],
    edges: [
      { id: 'c-app', from: 'c', to: 'app', direction: 'forward' },
      { id: 'app-cache', from: 'app', to: 'cache', direction: 'forward' },
      { id: 'cache-db', from: 'cache', to: 'db', direction: 'forward' },
      { id: 'app-db', from: 'app', to: 'db', direction: 'forward' },
    ],
    simulation: sim,
  };
}

function asideCache(): ArchitectureGraph {
  return {
    nodes: [node('c', 'client_web'), node('app', 'app_server', 2), node('cache', 'cache_redis', 1, cache), node('db', 'sql_db', 1, sql)],
    edges: [
      { id: 'c-app', from: 'c', to: 'app', direction: 'forward' },
      { id: 'app-cache', from: 'app', to: 'cache', direction: 'forward' },
      { id: 'app-db', from: 'app', to: 'db', direction: 'forward' },
    ],
    simulation: sim,
  };
}

function onlyThroughCache(): ArchitectureGraph {
  const g = seriesCache();
  return { ...g, edges: g.edges.filter((e) => e.id !== 'app-db') };
}

describe('Cache indisponível vira miss (BALANCEAMENTO §10 item 9)', () => {
  for (const [name, build] of [
    ['em série', onlyThroughCache],
    ['ao lado (cache-aside)', asideCache],
  ] as const) {
    it(`pôr um cache ${name} não baixa a disponibilidade`, () => {
      expect(evaluateSimulation(build()).availability).toBeGreaterThanOrEqual(evaluateSimulation(noCache()).availability);
    });

    it(`cache ${name} fora do ar: as leituras vão ao banco, sem erro`, () => {
      const up = evaluateSimulation(build());
      const down = evaluateSimulation(build(), { eventId: 'instance_crash', targetNodeId: 'cache' });
      expect(up.runtime.db!.servedRps).toBeLessThan(300);
      expect(down.runtime.db!.servedRps).toBeGreaterThanOrEqual(900);
      expect(down.availability).toBeCloseTo(evaluateSimulation(noCache()).availability, 2);
    });

    it(`cache ${name} com conexão instável: falha do cache vira miss`, () => {
      const flap = evaluateSimulation(build(), { eventId: 'connection_flap', targetNodeId: 'cache' });
      expect(flap.availability).toBeGreaterThan(99.5);
    });
  }

  it('cache que é o único caminho até o banco e cai não some com as leituras', () => {
    const down = evaluateSimulation(onlyThroughCache(), { eventId: 'instance_crash', targetNodeId: 'cache' });
    expect(down.edgeRps['cache-db']).toBe(1000);
    expect(down.readLatency.p50).toBeGreaterThan(evaluateSimulation(onlyThroughCache()).readLatency.p50);
  });
});

describe('Escrita atravessa o cache em série até o banco', () => {
  it('cache como único caminho: o banco recebe as escritas (write-through) e só os misses de leitura', () => {
    const ev = evaluateSimulation(onlyThroughCache());
    expect(ev.edgeRps['cache-db']).toBe(90 + 100);
    expect(ev.runtime.db!.servedRps).toBe(190);
  });

  it('app que também escreve no banco: o cache não repassa a escrita (write-around, sem contar duas vezes)', () => {
    const ev = evaluateSimulation(seriesCache());
    expect(ev.edgeRps['cache-db']).toBe(90);
    expect(ev.edgeRps['app-db']).toBe(100);
    expect(ev.runtime.db!.servedRps).toBe(190);
  });

  it('a escrita em série custa a ida ao banco e cai no banco se o cache cair', () => {
    const up = evaluateSimulation(onlyThroughCache());
    const aside = evaluateSimulation(asideCache());
    expect(up.writeLatency.p50).toBeGreaterThanOrEqual(aside.writeLatency.p50);
    const down = evaluateSimulation(onlyThroughCache(), { eventId: 'instance_crash', targetNodeId: 'cache' });
    expect(down.runtime.db!.servedRps).toBe(1000);
    expect(down.availability).toBeCloseTo(evaluateSimulation(noCache()).availability, 2);
  });

  it('réplica só de leitura atrás do cache não recebe escrita', () => {
    const g = onlyThroughCache();
    const replica: ComponentConfig = { ...sql, topologyRole: 'replica' } as ComponentConfig;
    const ev = evaluateSimulation({ ...g, nodes: g.nodes.map((n) => (n.id === 'db' ? { ...n, config: replica } : n)) });
    expect(ev.edgeRps['cache-db']).toBe(90);
  });
});

describe('429 de excedente fica fora do SLI (BALANCEAMENTO §10 item 10)', () => {
  function limited(excessShare: number): ArchitectureGraph {
    return {
      nodes: [
        node('c', 'client_web'),
        node('rl', 'rate_limiter', 2, { kind: 'rate_limiter', algorithm: 'sliding_window', limitPerSec: 100, scope: 'user' }),
        node('app', 'app_server', 4),
      ],
      edges: [
        { id: 'c-rl', from: 'c', to: 'rl', direction: 'forward' },
        { id: 'rl-app', from: 'rl', to: 'app', direction: 'forward' },
      ],
      simulation: { ...sim, rps: 5000, excessShare },
    };
  }

  it('o excedente recusado aparece como 429 e não como erro', () => {
    const ev = evaluateSimulation(limited(0.2));
    expect(ev.excessRejectedRps).toBe(1000);
    expect(ev.availability).toBe(evaluateSimulation(limited(0)).availability);
    expect(ev.nodes.rl).toBe('ok');
  });

  it('com o pico de 4× o legítimo que passa do App Server conta; o excedente recusado não', () => {
    const ev = evaluateSimulation(limited(0.2), { eventId: 'traffic_surge', magnitude: 4 });
    expect(ev.excessRejectedRps).toBe(4000);
    expect(ev.runtime.app!.utilization).toBeGreaterThan(1);
    expect(ev.availability).toBeLessThan(99);
  });
});
