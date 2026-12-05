import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentConfig, ComponentNode, SimulationSettings } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { normalizeGraph } from '../schema/normalize-graph';
import { checkPredicate } from '../missions/evaluate-mission';
import type { MissionWorkload } from '../missions/types';
import { evaluateSimulation } from './evaluate-simulation';
import { findHeadroom } from './headroom';

function node(id: string, type: ComponentType, replicas = 1, config?: ComponentConfig): ComponentNode {
  return { id, type, label: id, replicas, position: { x: 0, y: 0 }, ...(config ? { config } : {}) };
}
const edge = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, direction: 'forward' as const });
const sim = (extra: Partial<SimulationSettings>): SimulationSettings => ({ running: false, speed: 1, traffic: 1, readRatio: 50, ...extra });

const POSITION_ORDER = [
  { id: 'position', share: 0.9, readRatio: 0, entry: ['websocket_gateway' as const] },
  { id: 'order', share: 0.1, readRatio: 50, entry: ['load_balancer' as const] },
];

function twoDoors(simulation: Partial<SimulationSettings>): ArchitectureGraph {
  return {
    nodes: [
      node('c', 'client_mobile'),
      node('ws', 'websocket_gateway', 4),
      node('ca', 'cache_redis'),
      node('lb', 'load_balancer'),
      node('app', 'app_server', 4),
      node('sql', 'sql_db'),
    ],
    edges: [edge('c', 'ws'), edge('ws', 'ca'), edge('c', 'lb'), edge('lb', 'app'), edge('app', 'sql')],
    simulation: sim({ rps: 10_000, ...simulation }),
  };
}

describe('fluxo nomeado por aresta (BALANCEAMENTO §10 item 12)', () => {
  it('cada fluxo entra só pelas conexões do seu tipo de entrada', () => {
    const ev = evaluateSimulation(twoDoors({ flows: POSITION_ORDER }));
    expect(ev.edgeRps['c-ws']).toBe(9_000);
    expect(ev.edgeRps['c-lb']).toBe(1_000);
    expect(ev.runtime.sql!.servedRps).toBe(1_000);
  });

  it('sem fluxos, o cliente divide a carga por igual entre as conexões, como antes', () => {
    const ev = evaluateSimulation(twoDoors({}));
    expect(ev.edgeRps['c-ws']).toBe(5_000);
    expect(ev.edgeRps['c-lb']).toBe(5_000);
  });

  it('a mistura de leitura e escrita vem dos fluxos', () => {
    const ev = evaluateSimulation(twoDoors({ flows: POSITION_ORDER }));
    expect(ev.writeLatency.p50).toBeLessThan(ev.readLatency.p50);
  });

  it('fluxo sem conexão do tipo de entrada se espalha por todas, sem sumir', () => {
    const ev = evaluateSimulation(twoDoors({ flows: [{ id: 'x', share: 1, readRatio: 0, entry: ['api_gateway'] }] }));
    expect(ev.edgeRps['c-ws']! + ev.edgeRps['c-lb']!).toBe(10_000);
  });

  it('a normalização guarda os fluxos e descarta os inválidos', () => {
    const g = normalizeGraph(twoDoors({ flows: [...POSITION_ORDER, { id: '', share: 1, readRatio: 0, entry: ['cdn'] }] }));
    expect(g.simulation?.flows?.map((f) => f.id)).toEqual(['position', 'order']);
  });

  it('predicado de alcance mede só o fluxo pedido', () => {
    const workload: MissionWorkload = { totalRps: 10_000, readRatio: 5, flows: POSITION_ORDER };
    const g = twoDoors({});
    expect(checkPredicate(workload, g, { kind: 'reach', from: 'websocket_gateway', to: 'cache_redis', flow: 'position' }).ok).toBe(true);
    expect(checkPredicate(workload, g, { kind: 'reach', from: 'client_mobile', to: 'sql_db', flow: 'position' }).ok).toBe(false);
    expect(checkPredicate(workload, g, { kind: 'reach', from: 'client_mobile', to: 'sql_db', flow: 'order' }).ok).toBe(true);
  });
});

function gateway(replicas: number, connectionsPerReplica?: number, concurrentUsers?: number): ArchitectureGraph {
  return {
    nodes: [
      node('c', 'client_mobile'),
      node('ws', 'websocket_gateway', replicas, {
        kind: 'ws',
        fanOutLimit: 10_000,
        stickySessions: true,
        ...(connectionsPerReplica ? { connectionsPerReplica } : {}),
      }),
      node('app', 'app_server', 10),
    ],
    edges: [edge('c', 'ws'), edge('ws', 'app')],
    simulation: sim({ rps: 1_000, ...(concurrentUsers ? { concurrentUsers } : {}) }),
  };
}

describe('conexões por réplica no WebSocket Gateway (BALANCEAMENTO §10 item 13)', () => {
  it('conexões abertas acima do que as réplicas seguram saturam o gateway mesmo com pouco RPS', () => {
    const ev = evaluateSimulation(gateway(2, undefined, 300_000));
    expect(ev.runtime.ws!.utilization).toBe(1.5);
    expect(ev.nodes.ws).toBe('hot');
  });

  it('mais conexões por réplica ou mais réplicas dão conta', () => {
    expect(evaluateSimulation(gateway(2, 200_000, 300_000)).runtime.ws!.utilization).toBe(0.75);
    expect(evaluateSimulation(gateway(4, undefined, 300_000)).runtime.ws!.utilization).toBe(0.75);
  });

  it('sem usuários simultâneos o gateway mede só RPS, como antes', () => {
    expect(evaluateSimulation(gateway(2)).runtime.ws!.utilization).toBe(0.05);
  });

  it('a folga cresce as conexões junto com o tráfego', () => {
    const head = findHeadroom(gateway(2, undefined, 150_000));
    expect(head?.factor).toBeCloseTo(1.33, 1);
    expect(head?.bottleneckId).toBe('ws');
  });

  it('o valor por réplica é normalizado dentro dos limites', () => {
    const g = normalizeGraph(gateway(1, 5_000_000));
    expect(g.nodes[1]!.config).toMatchObject({ connectionsPerReplica: 1_000_000 });
  });
});

describe('contador compartilhado do limitador', () => {
  function limiter(): ArchitectureGraph {
    return {
      nodes: [
        node('c', 'client_web'),
        node('rl', 'rate_limiter', 2),
        node('ca', 'cache_redis'),
        node('app', 'app_server', 4),
      ],
      edges: [edge('c', 'rl'), edge('rl', 'ca'), edge('rl', 'app')],
      simulation: sim({ rps: 4_000, readRatio: 90 }),
    };
  }

  it('a seta Rate Limiter → Cache é o contador: não divide o tráfego com o App Server', () => {
    const ev = evaluateSimulation(limiter());
    expect(ev.runtime.app!.servedRps).toBe(4_000);
    expect(ev.runtime.ca!.servedRps).toBe(4_000);
  });

  it('contador fora do ar deixa a requisição passar (falha aberta)', () => {
    const up = evaluateSimulation(limiter());
    const down = evaluateSimulation(limiter(), { eventId: 'instance_crash', targetNodeId: 'ca' });
    expect(down.availability).toBeGreaterThanOrEqual(up.availability - 0.01);
  });
});

describe('pub/sub que entrega de volta aos gateways', () => {
  function chat(wsReplicas: number): ArchitectureGraph {
    return {
      nodes: [node('c', 'client_mobile'), node('ws', 'websocket_gateway', wsReplicas), node('app', 'app_server', 10), node('ps', 'pub_sub')],
      edges: [edge('c', 'ws'), edge('ws', 'app'), edge('app', 'ps'), edge('ps', 'ws')],
      simulation: sim({ rps: 10_000, readRatio: 50 }),
    };
  }

  it('a seta Pub/Sub → WebSocket que volta ao gateway conta como consumidor: a fila não cresce', () => {
    const ev = evaluateSimulation(chat(4));
    expect(ev.runtime.ps!.queueLagSeconds).toBe(0);
    expect(ev.nodes.ps).not.toBe('hot');
  });

  it('gateway sem folga para entregar faz o Pub/Sub atrasar', () => {
    const ev = evaluateSimulation(chat(1));
    expect(ev.runtime.ps!.queueLagSeconds).toBeGreaterThan(0);
  });
});
