import { describe, expect, it } from 'vitest';
import { applyVerdictRules } from './apply-verdict';
import { evaluateStructuralRubric } from './evaluate-structural-rubric';
import { evaluateCostBudget } from './evaluate-cost-budget';
import { getProblem } from '../problems';
import { getMission, MISSION_FIXTURES } from '../missions/fichas';
import { withMissionWorkload } from '../missions/mission-load';
import { e, kafka, n, sql } from '../missions/fichas/kit';
import { analyzePaths, analyzeTopology } from '../simulation/analyze-topology';
import { evaluateSimulation } from '../simulation/evaluate-simulation';
import { findHeadroom } from '../simulation/headroom';
import type { ArchitectureGraph } from '../schema/architecture-graph';

const clone = (key: string): ArchitectureGraph => structuredClone(MISSION_FIXTURES[key]!);
const atMission = (id: string, g: ArchitectureGraph) => withMissionWorkload(g, getMission(id)!.workload);
const codesOf = (id: string, g: ArchitectureGraph) => evaluateStructuralRubric({ problem: getProblem(id)!, graph: g, locale: 'pt-BR' }).codes;
const topo = (id: string, g: ArchitectureGraph) => analyzeTopology(atMission(id, g)).map((f) => f.code);

function verdictOf(id: string, g: ArchitectureGraph) {
  const r = evaluateStructuralRubric({ problem: getProblem(id)!, graph: g, locale: 'pt-BR' });
  return applyVerdictRules(Math.max(0, r.scoreBeforeBudget - (r.budget?.penalty ?? 0)), [...r.blockers, ...r.majors]);
}

describe('UNREACHABLE e NO_SINK (AD-130)', () => {
  it('nó que nenhum cliente alcança vira UNREACHABLE; no ótimo, nenhum', () => {
    const g = clone('url-shortener/great');
    g.edges = g.edges.filter((x) => x.to !== 'cache');
    g.edges.push(e('cache', 'db'));
    const found = analyzePaths(g).find((f) => f.code === 'UNREACHABLE');
    expect(found?.nodeIds).toEqual(['cache']);
    expect(found?.severity).toBe('major');
    expect(analyzePaths(clone('url-shortener/great'))).toEqual([]);
  });

  it('cliente que não chega a armazenamento (sem setas ou invertidas) é NO_SINK bloqueador', () => {
    const none = clone('url-shortener/great');
    none.edges = [];
    const reversed = clone('url-shortener/great');
    reversed.edges = reversed.edges.map((x) => ({ ...x, from: x.to, to: x.from }));
    for (const g of [none, reversed]) {
      const f = analyzePaths(g).find((x) => x.code === 'NO_SINK');
      expect(f?.severity).toBe('blocker');
      expect(codesOf('url-shortener', g)).toContain('NO_SINK');
    }
  });

  it('desenho sem armazenamento de propósito, com setas que fluem, não é NO_SINK', () => {
    const relay: ArchitectureGraph = { nodes: [n('c', 'client_web'), n('app', 'app_server', 2)], edges: [e('c', 'app')] };
    expect(analyzePaths(relay).map((f) => f.code)).not.toContain('NO_SINK');
  });
});

describe('SPOF conta réplicas (AD-130)', () => {
  it('banco com fator de replicação 3 não é SPOF; com 1, é', () => {
    const g = clone('url-shortener/great');
    expect(topo('url-shortener', g).filter((c) => c === 'SPOF')).toEqual([]);
    g.nodes = g.nodes.map((x) => (x.type === 'sql_db' ? { ...x, config: sql(2, 1) } : x));
    expect(analyzeTopology(atMission('url-shortener', g)).some((f) => f.code === 'SPOF' && f.nodeIds.includes('db'))).toBe(true);
  });
});

describe('escrita em réplica só de leitura (AD-130)', { timeout: 20_000 }, () => {
  const replicaOnly = () => {
    const g = clone('url-shortener/great');
    g.nodes = g.nodes.map((x) => (x.type === 'sql_db' ? { ...x, config: { ...(sql(2, 3) as object), topologyRole: 'replica', accessPattern: 'read' } as never } : x));
    return g;
  };

  it('o motor falha as escritas (números diferentes do primário) e o juiz dá bloqueador', () => {
    const primary = evaluateSimulation(atMission('url-shortener', clone('url-shortener/great')));
    const replica = evaluateSimulation(atMission('url-shortener', replicaOnly()));
    expect(replica.availability).toBeLessThan(primary.availability - 5);
    expect(replica.errorRate).toBeGreaterThan(0.05);
    expect(codesOf('url-shortener', replicaOnly())).toContain('WRITE_TO_READ_REPLICA');
    expect(verdictOf('url-shortener', replicaOnly())).toBe('FAIL');
  });

  it('primário + réplica de leitura, ou réplica com escrita indo para uma fila, não disparam', () => {
    const g = clone('url-shortener/great');
    g.nodes.push({ ...n('ro', 'sql_db', 1, { ...(sql(2, 1) as object), topologyRole: 'replica', accessPattern: 'read' } as never) });
    g.edges.push(e('app', 'ro'));
    expect(analyzePaths(g).map((f) => f.code)).not.toContain('WRITE_TO_READ_REPLICA');
    const queued = replicaOnly();
    queued.nodes.push(n('q', 'message_queue'));
    queued.edges.push(e('app', 'q'));
    expect(analyzePaths(queued).map((f) => f.code)).not.toContain('WRITE_TO_READ_REPLICA');
  });
});

describe('cliente sem saída no motor (AD-130)', () => {
  it('setas invertidas: disponibilidade 0 e folga 0, não p99 = 0 com 100 %', () => {
    const g = clone('url-shortener/great');
    g.edges = g.edges.map((x) => ({ ...x, from: x.to, to: x.from }));
    const loaded = atMission('url-shortener', g);
    expect(evaluateSimulation(loaded).availability).toBe(0);
    expect(findHeadroom(loaded)?.maxRps).toBe(0);
    expect(findHeadroom(atMission('url-shortener', clone('url-shortener/great')))!.factor).toBeGreaterThanOrEqual(1);
  });
});

describe('MISSING_MQ sem falso positivo (AD-130)', () => {
  it('encurtador ótimo (1.160 escritas/s síncronas num banco folgado) não recebe MISSING_MQ', () => {
    expect(topo('url-shortener', clone('url-shortener/great'))).not.toContain('MISSING_MQ');
  });

  it('banco escrito de forma síncrona e saturado recebe MISSING_MQ', () => {
    expect(topo('url-shortener', clone('url-shortener/bad'))).not.toContain('MISSING_MQ');
    const hot: ArchitectureGraph = {
      nodes: [n('c', 'client_web'), n('app', 'app_server', 20), n('db', 'sql_db', 1, sql(1, 1))],
      edges: [e('c', 'app'), e('app', 'db')],
      simulation: { running: false, speed: 1, traffic: 1, readRatio: 30, readRps: 500, writeRps: 20_000 },
    };
    expect(analyzeTopology(hot).map((f) => f.code)).toContain('MISSING_MQ');
  });
});

describe('antipadrões por caminho (AD-130)', { timeout: 20_000 }, () => {
  it('F2: limitador fora do caminho é bloqueador; no ótimo, não', () => {
    const g = clone('rate-limiter/great');
    g.edges = g.edges.filter((x) => x.id !== 'rl-app' && x.id !== 'gw-rl');
    g.edges.push(e('gw', 'app'), e('app', 'rl'));
    expect(codesOf('rate-limiter', g)).toContain('limiter-off-path');
    expect(codesOf('rate-limiter', clone('rate-limiter/great'))).not.toContain('limiter-off-path');
  });

  it('F2: limitador sem seta para o contador dispara mesmo com cache no canvas', () => {
    const g = clone('rate-limiter/great');
    g.edges = g.edges.filter((x) => x.id !== 'rl-counter');
    g.edges.push(e('app', 'counter'));
    expect(codesOf('rate-limiter', g)).toContain('limiter-without-counter');
    expect(codesOf('rate-limiter', clone('rate-limiter/great'))).not.toContain('limiter-without-counter');
  });

  it('M1: pub/sub que não entrega a nenhum gateway dispara; o ótimo não', () => {
    const g = clone('chat-system/great');
    g.edges = g.edges.filter((x) => x.from !== 'ps' && x.to !== 'ps');
    expect(codesOf('chat-system', g)).toContain('pubsub-off-route');
    expect(codesOf('chat-system', clone('chat-system/great'))).not.toContain('pubsub-off-route');
  });

  it('M2: fila sem consumidor é bloqueador; o ótimo não', () => {
    const g = clone('news-feed/great');
    g.edges = g.edges.filter((x) => x.from !== 'stream');
    expect(codesOf('news-feed', g)).toContain('queue-without-consumer');
    expect(codesOf('news-feed', clone('news-feed/great'))).not.toContain('queue-without-consumer');
  });

  it('D1: posições chegando ao SQL disparam mesmo com cache no canvas; o ótimo não', () => {
    const g = clone('delivery-app/great');
    g.edges = g.edges.map((x) => (x.id === 'ws-stream' ? e('ws', 'orders') : x));
    expect(codesOf('delivery-app', g)).toContain('positions-in-sql');
    expect(codesOf('delivery-app', clone('delivery-app/great'))).not.toContain('positions-in-sql');
  });

  it('D1: durabilidade vale também para kafka (memória dispara, disco não)', () => {
    const g = clone('delivery-app/great');
    g.nodes = g.nodes.map((x) => (x.id === 'events' ? { ...x, config: { ...(kafka(6) as object), durability: 'memory', replicationFactor: 1 } as never } : x));
    expect(codesOf('delivery-app', g)).toContain('payments-durable-queue');
    expect(codesOf('delivery-app', clone('delivery-app/great'))).not.toContain('payments-durable-queue');
  });
});

describe('teto de custo soft no F1 (AD-130)', { timeout: 20_000 }, () => {
  it('força bruta (100 réplicas) leva penalidade proporcional e não passa; o ótimo fica sem penalidade', () => {
    const brute = clone('url-shortener/great');
    brute.nodes = brute.nodes.map((x) => ({ ...x, replicas: x.type === 'client_web' ? 1 : 100 }));
    const report = evaluateCostBudget(getProblem('url-shortener')!, brute, 'pt-BR')!;
    expect(report.enforcement).toBe('soft');
    expect(report.penalty).toBe(30);
    expect(report.issues.every((i) => i.severity === 'major')).toBe(true);
    expect(verdictOf('url-shortener', brute)).not.toBe('PASS');
    expect(evaluateCostBudget(getProblem('url-shortener')!, clone('url-shortener/great'), 'pt-BR')!.penalty).toBe(0);
  });

  it('pouco acima do teto custa poucos pontos (proporcional, não degrau)', () => {
    const pricier = clone('url-shortener/great');
    pricier.nodes = pricier.nodes.map((x) => (x.type === 'app_server' ? { ...x, replicas: 30 } : x));
    const report = evaluateCostBudget(getProblem('url-shortener')!, pricier, 'pt-BR')!;
    expect(report.status).toBe('over');
    expect(report.penalty).toBeGreaterThan(0);
    expect(report.penalty).toBeLessThan(15);
  });
});

