import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentConfig, ComponentNode } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { normalizeGraph } from '../schema/normalize-graph';
import { analyzeTopology } from './analyze-topology';
import { evaluateSimulation } from './evaluate-simulation';

/** Auditoria das runas: cada uma sozinha e com as vizinhas típicas, contra o que acontece na vida real. */

function node(id: string, type: ComponentType, replicas = 1, config?: ComponentConfig): ComponentNode {
  return { id, type, label: id, replicas, position: { x: 0, y: 0 }, ...(config ? { config } : {}) };
}
const edge = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, direction: 'forward' as const });
const sim = (rps: number, readRatio: number) => ({ running: true, speed: 1, traffic: 1, rps, readRatio });
const sql = (rf: number): ComponentConfig => ({ kind: 'sql_db', accessPattern: 'read_write', topologyRole: 'primary', replicationFactor: rf, shardCount: 1, keySkew: 0, consistency: 'eventual', indexHealth: 'good' } as unknown as ComponentConfig);
const codes = (g: ArchitectureGraph) => analyzeTopology(g).map((f) => `${f.code}:${f.nodeIds.join(',')}`);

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

describe('Monitoring e Logging ficam fora do caminho crítico', () => {
  function observed(rps: number): ArchitectureGraph {
    return {
      nodes: [node('c', 'client_web'), node('lb', 'load_balancer'), node('app', 'app_server', 40), node('cache', 'cache_redis', 3), node('db', 'nosql_db', 1, { kind: 'nosql_db', accessPattern: 'read_write', topologyRole: 'primary', model: 'document', shardCount: 20, consistency: 'quorum' } as unknown as ComponentConfig), node('mon', 'monitoring'), node('log', 'logging')],
      edges: [edge('c', 'lb'), edge('lb', 'app'), edge('app', 'cache'), edge('app', 'db'), edge('lb', 'mon'), edge('app', 'mon'), edge('cache', 'mon'), edge('db', 'mon'), edge('lb', 'log'), edge('app', 'log')],
      simulation: sim(rps, 90),
    };
  }
  it('não somam latência nem derrubam requisição', () => {
    const g = observed(20_000);
    const bare = { ...g, nodes: g.nodes.filter((n) => n.id !== 'mon' && n.id !== 'log'), edges: g.edges.filter((e) => e.to !== 'mon' && e.to !== 'log') };
    expect(evaluateSimulation(g).readLatency).toEqual(evaluateSimulation(bare).readLatency);
    expect(evaluateSimulation(g).availability).toBe(evaluateSimulation(bare).availability);
  });
  it('nunca viram gargalo (BOTTLENECK) só por observar muitas peças sob carga alta', () => {
    const g = observed(60_000);
    expect(codes(g).filter((c) => c.includes(':mon') || c.includes(':log'))).toEqual([]);
    const ev = evaluateSimulation(g);
    expect(ev.nodes.mon).toBe('warn');
    expect(ev.reasonCodes.mon?.code).toBe('observability-sampled');
  });
});

describe('CDN na frente da origem', () => {
  function site(hit: number): ArchitectureGraph {
    return {
      nodes: [node('c', 'client_web'), node('cdn', 'cdn', 1, { kind: 'cdn', hitRate: hit, ttlSeconds: 3600, edgeRegions: 10 } as unknown as ComponentConfig), node('lb', 'load_balancer'), node('app', 'app_server', 4), node('db', 'sql_db', 1, sql(2))],
      edges: [edge('c', 'cdn'), edge('cdn', 'lb'), edge('lb', 'app'), edge('app', 'db')],
      simulation: sim(10_000, 90),
    };
  }
  it('a origem recebe só as leituras que erram a borda e todas as escritas', () => {
    const g = site(80);
    const ev = evaluateSimulation(g);
    const hit = (normalizeGraph(g).nodes.find((n) => n.id === 'cdn')!.config as { hitRate: number }).hitRate / 100;
    expect(ev.edgeRps['cdn-lb']).toBe(Math.round(9000 * (1 - hit) + 1000));
  });
  it('acerto de borda responde perto do usuário: leitura mediana bem abaixo do RTT até a origem', () => {
    const ev = evaluateSimulation(site(95));
    expect(ev.readLatency.p50).toBeLessThan(30);
    expect(ev.writeLatency.p50).toBeGreaterThan(30);
  });
});

describe('Search Engine indexa fora do caminho da escrita', () => {
  function shop(): ArchitectureGraph {
    return {
      nodes: [node('c', 'client_web'), node('app', 'app_server', 4), node('db', 'sql_db', 1, sql(2)), node('relay', 'outbox_relay'), node('k', 'kafka'), node('idx', 'worker', 8), node('search', 'search_engine')],
      edges: [edge('c', 'app'), edge('app', 'db'), edge('app', 'search'), edge('db', 'relay'), edge('relay', 'k'), edge('k', 'idx'), edge('idx', 'search')],
      simulation: sim(2000, 80),
    };
  }
  it('o app só lê do índice; quem escreve nele é o indexador, no ritmo dele', () => {
    const ev = evaluateSimulation(shop());
    expect(ev.edgeRps['app-search']).toBe(1600);
    // 3 partitions: the indexers write 300/s; the rest of the 400 events/s waits in the log
    expect(ev.edgeRps['idx-search']).toBe(300);
    expect(ev.runtime.search!.droppedRps).toBe(0);
    expect(ev.runtime.k!.queueLagSeconds).toBeGreaterThan(0);
  });
  it('a escrita do cliente não espera o índice', () => {
    const g = shop();
    const without = { ...g, nodes: g.nodes.filter((n) => !['relay', 'k', 'idx'].includes(n.id)), edges: g.edges.filter((e) => !['db-relay', 'relay-k', 'k-idx', 'idx-search'].includes(e.id)) };
    expect(evaluateSimulation(g).writeLatency.p50).toBeLessThan(evaluateSimulation(without).writeLatency.p50 + 5);
  });
});

describe('Outbox Relay e broker fora', () => {
  it('broker caído vira atraso no relay; a escrita do cliente continua terminando no commit', async () => {
    const { neutralChaosEffects } = await import('../resilience/chaos-modifiers');
    const g: ArchitectureGraph = {
      nodes: [node('c', 'client_web'), node('app', 'app_server', 3), node('db', 'sql_db', 1, sql(2)), node('relay', 'outbox_relay', 2), node('k', 'kafka'), node('w', 'worker', 4)],
      edges: [edge('c', 'app'), edge('app', 'db'), edge('db', 'relay'), edge('relay', 'k'), edge('k', 'w')],
      simulation: sim(1000, 50),
    };
    const fx = neutralChaosEffects();
    fx.capacityMultiplierByNode.k = 0;
    const calm = evaluateSimulation(g);
    const down = evaluateSimulation(g, fx);
    expect(down.availability).toBe(calm.availability);
    expect(down.runtime.relay!.queueLagSeconds).toBeGreaterThan(0);
  });
});

describe('Worker grava num banco mais lento do que ele', () => {
  it('o banco atrás do worker não recusa: o worker anda no ritmo do banco e o resto espera na fila', () => {
    const g: ArchitectureGraph = {
      nodes: [node('c', 'client_web'), node('app', 'app_server', 4), node('q', 'message_queue'), node('w', 'worker', 30, { kind: 'worker', concurrency: 4, dlq: true } as unknown as ComponentConfig), node('db', 'sql_db', 1, sql(1))],
      edges: [edge('c', 'app'), edge('app', 'q'), edge('q', 'w'), edge('w', 'db')],
      simulation: sim(3000, 0),
    };
    const ev = evaluateSimulation(g);
    expect(ev.runtime.db!.droppedRps).toBe(0);
    expect(ev.runtime.db!.utilization).toBe(1);
    expect(ev.nodes.db).toBe('warn');
    expect(ev.runtime.w!.servedRps).toBe(1200);
    expect(ev.pacedBy).toEqual({ w: 'db' });
    expect(ev.reasonCodes.w?.code).toBe('consumer-waits-store');
    expect(ev.runtime.q!.queueLagSeconds).toBeGreaterThan(0);
    const lag = analyzeTopology(g).find((f) => f.code === 'QUEUE_LAG')!;
    expect(lag.nodeIds).toEqual(['q', 'w', 'db']);
    expect(lag.reasonPt).toContain('mais consumidores não drenam');
    expect(codes(g).filter((c) => c.startsWith('BOTTLENECK'))).toEqual([]);
  });
  it('banco compartilhado: as escritas síncronas do app chegam primeiro e o worker usa só a folga', () => {
    const g: ArchitectureGraph = {
      nodes: [node('c', 'client_web'), node('app', 'app_server', 4), node('db', 'sql_db', 1, sql(1)), node('q', 'message_queue'), node('w', 'worker', 30, { kind: 'worker', concurrency: 4, dlq: true } as unknown as ComponentConfig)],
      edges: [edge('c', 'app'), edge('app', 'db'), edge('app', 'q'), edge('q', 'w'), edge('w', 'db')],
      simulation: sim(1000, 0),
    };
    const ev = evaluateSimulation(g);
    expect(ev.runtime.db!.droppedRps).toBe(0);
    expect(ev.edgeRps['w-db']).toBe(200);
    expect(ev.availability).toBeGreaterThan(98);
  });
  it('leitura síncrona que só chega ao banco depois da fila (por um nó que a fila também alimenta) entra na conta antes do worker', () => {
    const g: ArchitectureGraph = {
      nodes: [
        node('c', 'client_web'), node('app', 'app_server', 8), node('tl', 'cache_redis'),
        node('db', 'nosql_db', 1, { kind: 'nosql_db', accessPattern: 'read_write', topologyRole: 'primary', model: 'document', shardCount: 4, consistency: 'quorum' } as unknown as ComponentConfig),
        node('k', 'kafka', 1, { kind: 'kafka', durability: 'disk', partitionCount: 24, retentionHours: 168, replicationFactor: 3 } as unknown as ComponentConfig),
        node('w', 'worker', 40, { kind: 'worker', concurrency: 64, dlq: true } as unknown as ComponentConfig), node('rank', 'microservice', 4),
      ],
      // the rank service writes the timeline cache, which writes through to the database: it reaches the database only after the log
      edges: [edge('c', 'app'), edge('app', 'tl'), edge('tl', 'db'), edge('app', 'k'), edge('k', 'w'), edge('w', 'db'), edge('k', 'rank'), edge('rank', 'tl')],
      simulation: { ...sim(12_000, 50), fanOut: [{ from: 'kafka', to: 'worker', factor: 10 }] },
    };
    const ev = evaluateSimulation(g);
    expect(ev.runtime.db!.droppedRps).toBe(0);
    expect(ev.runtime.db!.utilization).toBeLessThanOrEqual(1);
    expect(ev.pacedBy).toEqual({ w: 'db' });
    expect(ev.edgeRps['rank-tl']).toBeGreaterThan(0);
    expect(ev.runtime.k!.queueLagSeconds).toBeGreaterThan(0);
  });
});

describe('Notification atrás de fila', () => {
  it('o serviço de push puxa no ritmo dele e o excesso espera no tópico', () => {
    const g: ArchitectureGraph = {
      nodes: [node('c', 'client_mobile'), node('app', 'app_server', 4), node('ps', 'pub_sub'), node('push', 'notification')],
      edges: [edge('c', 'app'), edge('app', 'ps'), edge('ps', 'push')],
      simulation: sim(3000, 0),
    };
    const ev = evaluateSimulation(g);
    expect(ev.runtime.push!.droppedRps).toBe(0);
    expect(ev.nodes.push).toBe('warn');
    expect(ev.runtime.ps!.queueLagSeconds).toBeGreaterThan(0);
  });
});
