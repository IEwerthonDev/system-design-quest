import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentConfig, ComponentNode } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { evaluateSimulation } from './evaluate-simulation';

/** Auditoria das runas: cada uma sozinha e com as vizinhas típicas, contra o que acontece na vida real. */

function node(id: string, type: ComponentType, replicas = 1, config?: ComponentConfig): ComponentNode {
  return { id, type, label: id, replicas, position: { x: 0, y: 0 }, ...(config ? { config } : {}) };
}
const edge = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, direction: 'forward' as const });
const sim = (rps: number, readRatio: number) => ({ running: true, speed: 1, traffic: 1, rps, readRatio });
const sql = (rf: number): ComponentConfig => ({ kind: 'sql_db', accessPattern: 'read_write', topologyRole: 'primary', replicationFactor: rf, shardCount: 1, keySkew: 0, consistency: 'eventual', indexHealth: 'good' } as unknown as ComponentConfig);

describe('Load Balancer: o health check só vale para quem está atrás dele', () => {
  function lbApp(healthCheck: boolean): ArchitectureGraph {
    return {
      nodes: [node('c', 'client_web'), node('lb', 'load_balancer', 1, { kind: 'lb', algorithm: 'round_robin', healthCheck }), node('app', 'app_server', 3), node('db', 'sql_db', 1, sql(2))],
      edges: [edge('c', 'lb'), edge('lb', 'app'), edge('app', 'db')],
      simulation: sim(1000, 50),
    };
  }
  it('sem health check, a réplica caída do app continua recebendo tráfego: a disponibilidade cai', () => {
    expect(evaluateSimulation(lbApp(false)).availability).toBeLessThan(evaluateSimulation(lbApp(true)).availability);
  });
  it('o failover do primário SQL (réplica promovida pelo próprio banco) não depende do health check do balanceador', () => {
    const on = evaluateSimulation(lbApp(true));
    const off = evaluateSimulation(lbApp(false));
    const appOnly = (ev: typeof on) => ev.availability;
    // tirar o health check do LB custa só a parte do app (3 réplicas sem failover), nunca a do banco
    const g = lbApp(false);
    g.nodes = g.nodes.map((n) => (n.id === 'db' ? { ...n, config: sql(1) } : n));
    const offNoReplica = evaluateSimulation(g);
    expect(appOnly(off)).toBeGreaterThan(appOnly(offNoReplica));
    expect(on.availability - off.availability).toBeLessThan(0.6);
  });
});
