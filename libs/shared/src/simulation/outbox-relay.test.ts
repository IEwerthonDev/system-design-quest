import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentNode, OutboxConfig } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { neutralChaosEffects } from '../resilience/chaos-modifiers';
import { evaluateSimulation } from './evaluate-simulation';

function node(id: string, type: ComponentType, replicas = 1, config?: OutboxConfig): ComponentNode {
  return { id, type, label: id, replicas, position: { x: 0, y: 0 }, ...(config ? { config } : {}) };
}
const edge = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, direction: 'forward' as const });

const RPS = 1_000;
const WRITES = 600;

function design(withRelay: boolean, relay?: OutboxConfig): ArchitectureGraph {
  const nodes = [node('c', 'client_web'), node('app', 'app_server', 2), node('db', 'sql_db'), node('mq', 'message_queue'), node('w', 'worker', 4)];
  const edges = [edge('c', 'app'), edge('app', 'db'), edge('mq', 'w')];
  if (withRelay) {
    nodes.push(node('relay', 'outbox_relay', 1, relay));
    edges.push(edge('db', 'relay'), edge('relay', 'mq'));
  } else {
    edges.push(edge('app', 'mq'));
  }
  return { nodes, edges, simulation: { running: false, speed: 1, traffic: 1, rps: RPS, readRatio: 40 } };
}

function brokerDown() {
  const fx = neutralChaosEffects();
  fx.capacityMultiplierByNode.mq = 0;
  fx.errorRateByNode.mq = 1;
  return fx;
}

describe('Outbox Relay (CDC): o relay fica fora do caminho da escrita', () => {
  it('com relay, o broker parado não derruba a escrita: o evento espera no relay como atraso', () => {
    const healthy = evaluateSimulation(design(true));
    const down = evaluateSimulation(design(true), brokerDown());
    expect(down.availability).toBeCloseTo(healthy.availability, 3);
    expect(down.runtime.relay!.queueLagSeconds).toBeGreaterThan(0);
    expect(down.nodes.mq).toBe('hot');
    expect(down.backingUp).toContain('relay');
  });

  it('sem relay, com seta direta serviço → fila, o broker parado derruba as escritas como antes', () => {
    const healthy = evaluateSimulation(design(false));
    const down = evaluateSimulation(design(false), brokerDown());
    expect(healthy.availability - down.availability).toBeGreaterThan(50);
  });

  it('o relay publica no broker um evento por escrita de negócio', () => {
    const ev = evaluateSimulation(design(true));
    expect(ev.edgeRps['db-relay']).toBe(WRITES);
    expect(ev.edgeRps['relay-mq']).toBe(WRITES);
  });
});

describe('Outbox Relay (CDC): custo no banco de origem', () => {
  it('a linha de outbox na mesma transação soma meia escrita por evento no banco', () => {
    const without = evaluateSimulation(design(false));
    const tailing = evaluateSimulation(design(true));
    expect(without.runtime.db!.servedRps).toBe(RPS);
    expect(tailing.runtime.db!.servedRps).toBe(RPS + WRITES * 0.5);
  });

  it('em polling o relay também lê a tabela (uma leitura por evento) e move 60 % do que move lendo o log', () => {
    const tailing = evaluateSimulation(design(true, { kind: 'outbox', mode: 'log_tailing', pollIntervalMs: 500 }));
    const polling = evaluateSimulation(design(true, { kind: 'outbox', mode: 'polling', pollIntervalMs: 500 }));
    expect(polling.runtime.db!.servedRps - tailing.runtime.db!.servedRps).toBe(WRITES);
    expect(polling.runtime.relay!.capacityRps).toBe(Math.round(tailing.runtime.relay!.capacityRps * 0.6));
  });

  it('o atraso mínimo é ~0,1 s lendo o log e metade do intervalo em polling', () => {
    const tailing = evaluateSimulation(design(true, { kind: 'outbox', mode: 'log_tailing', pollIntervalMs: 500 }));
    const polling = evaluateSimulation(design(true, { kind: 'outbox', mode: 'polling', pollIntervalMs: 2_000 }));
    expect(tailing.latencyMs.relay).toBe(100);
    expect(polling.latencyMs.relay).toBe(1_000);
  });

  it('cada réplica do relay entra na conta do mês', () => {
    const one = evaluateSimulation(design(true));
    const g = design(true);
    g.nodes = g.nodes.map((n) => (n.id === 'relay' ? { ...n, replicas: 3 } : n));
    const three = evaluateSimulation(g);
    expect(one.costByNode!.relay).toBe(45);
    expect(three.costByNode!.relay).toBe(135);
  });
});
