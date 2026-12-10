import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentConfig } from '../schema/architecture-graph';
import { normalizeGraph, SANDBOX_PROBLEM_ID } from '../schema/normalize-graph';
import { listArchivedProblems, listProblems } from '../problems';
import { analyzeTopology } from './analyze-topology';
import { EXACTLY_ONCE_PROBLEMS } from './idempotency';
import { design, e, kafka, mq, n, sql, worker } from '../missions/fichas/kit';
import { evaluateSimulation } from './evaluate-simulation';

const WRITES = 1_000;

const load = (g: ArchitectureGraph): ArchitectureGraph => ({
  ...g,
  simulation: { running: false, speed: 1, traffic: 1, readRatio: 0, rps: WRITES, readRps: 0, writeRps: WRITES },
});

const compute = (idempotency?: boolean): ComponentConfig => ({ kind: 'compute', stateless: true, maxRpsPerReplica: 0, ...(idempotency === undefined ? {} : { idempotency }) });

/** Client → API Gateway (with retries) → App → SQL: the synchronous write path of an order. */
function retried(retryMax: number, idempotency?: boolean): ArchitectureGraph {
  return load(
    design(
      [
        n('client', 'client_mobile'),
        n('gw', 'api_gateway', 2, { kind: 'api_gateway', authRequired: false, timeoutMs: 3000, retryMax, retryBudgetPct: 20 }),
        n('app', 'app_server', 4, compute(idempotency)),
        n('db', 'sql_db', 1, sql(4, 2)),
      ],
      [e('client', 'gw'), e('gw', 'app'), e('app', 'db')],
    ),
  );
}

/** App publishes the charge to a queue; a Worker consumes it and writes the ledger. */
function charged(queue: 'kafka' | 'mq' | 'mq-at-most-once', workerIdempotent?: boolean, appIdempotent?: boolean): ArchitectureGraph {
  const q =
    queue === 'kafka'
      ? n('q', 'kafka', 1, kafka(6))
      : n('q', 'message_queue', 1, queue === 'mq' ? mq() : { kind: 'mq', durability: 'disk', partitionCount: 3, delivery: 'at_most_once' });
  const w = worker(64, true);
  return load(
    design(
      [
        n('client', 'client_mobile'),
        n('app', 'app_server', 4, compute(appIdempotent)),
        q,
        n('pay', 'worker', 4, workerIdempotent === undefined ? w : { ...w, idempotency: workerIdempotent } as ComponentConfig),
        n('ledger', 'sql_db', 1, sql(4, 2)),
      ],
      [e('client', 'app'), e('app', 'q'), e('q', 'pay'), e('pay', 'ledger')],
    ),
  );
}

describe('duplicate writes and idempotency (AD-142)', () => {
  it('a gateway that retries makes writes land twice; idempotency in the service that writes brings it to 0', () => {
    const plain = evaluateSimulation(retried(2));
    const keyed = evaluateSimulation(retried(2, true));
    expect(plain.duplicateWritePct).toBeGreaterThan(0);
    expect(plain.duplicateWrites!.app!.sources).toEqual(['gw']);
    expect(plain.duplicateWrites!.app!.rps).toBeGreaterThan(0);
    expect(keyed.duplicateWritePct).toBe(0);
    expect(keyed.duplicateWrites!.app!.rps).toBe(0);
  });

  it('with no retries nothing is written twice, idempotency or not', () => {
    expect(evaluateSimulation(retried(0)).duplicateWritePct).toBe(0);
  });

  it('a queue that redelivers (Kafka, at-least-once) makes the worker charge twice; a DLQ does not prevent it, idempotency does', () => {
    for (const queue of ['kafka', 'mq'] as const) {
      const plain = evaluateSimulation(charged(queue));
      expect(plain.duplicateWrites!.pay!.pct).toBeGreaterThan(0);
      expect(plain.duplicateWrites!.pay!.sources).toEqual(['q']);
      expect(evaluateSimulation(charged(queue, true)).duplicateWrites!.pay!.pct).toBe(0);
    }
  });

  it('idempotency before the queue does not cover the redelivery after it', () => {
    expect(evaluateSimulation(charged('kafka', false, true)).duplicateWrites!.pay!.pct).toBeGreaterThan(0);
  });

  it('at-most-once never delivers twice', () => {
    expect(evaluateSimulation(charged('mq-at-most-once')).duplicateWritePct).toBe(0);
  });

  it('idempotency costs one read of the key per write in the database it writes', () => {
    const dbOffered = (g: ArchitectureGraph) => {
      const ev = evaluateSimulation(g);
      return ev.edgeRps['app-db']!;
    };
    expect(dbOffered(retried(0, true))).toBeCloseTo(2 * dbOffered(retried(0)), 0);
    const ledgerEdge = (g: ArchitectureGraph) => evaluateSimulation(g).edgeRps['pay-ledger']!;
    expect(ledgerEdge(charged('kafka', true))).toBeCloseTo(2 * ledgerEdge(charged('kafka')), 0);
    expect(evaluateSimulation(retried(0, true)).writeLatency.p50).toBeGreaterThan(evaluateSimulation(retried(0)).writeLatency.p50);
  });

  it('off, absent and false behave the same, and normalization keeps only an explicit true (no migration)', () => {
    expect(evaluateSimulation(retried(2, false))).toEqual(evaluateSimulation(retried(2)));
    expect(evaluateSimulation(charged('kafka', false))).toEqual(evaluateSimulation(charged('kafka')));
    const cfg = (g: ArchitectureGraph, id: string) => normalizeGraph(g).nodes.find((x) => x.id === id)!.config as unknown as Record<string, unknown>;
    expect('idempotency' in cfg(retried(2), 'app')).toBe(false);
    expect('idempotency' in cfg(retried(2, false), 'app')).toBe(false);
    expect(cfg(retried(2, true), 'app').idempotency).toBe(true);
    expect('idempotency' in cfg(charged('kafka', false), 'pay')).toBe(false);
    expect(cfg(charged('kafka', true), 'pay').idempotency).toBe(true);
  });
});

describe('DUPLICATE_WRITES (AD-142)', () => {
  const dup = (g: ArchitectureGraph, problemId?: string) => analyzeTopology(g, undefined, { problemId }).filter((f) => f.code === 'DUPLICATE_WRITES');

  it('names the writer and who repeats, in the D1 and the Laboratório, and goes away with idempotency', () => {
    for (const problemId of ['delivery-app', SANDBOX_PROBLEM_ID]) {
      const found = dup(charged('kafka'), problemId);
      expect(found).toHaveLength(1);
      expect(found[0]!.severity).toBe('minor');
      expect(found[0]!.nodeIds).toEqual(['pay', 'q']);
      expect(dup(retried(2), problemId)[0]!.nodeIds).toEqual(['app', 'gw']);
      expect(dup(charged('kafka', true), problemId)).toHaveLength(0);
      expect(dup(retried(2, true), problemId)).toHaveLength(0);
    }
  });

  it('stays out where exactly-once is not asked: F1–M2, the Ultimatum and no context', () => {
    for (const problemId of ['url-shortener', 'rate-limiter', 'chat-system', 'news-feed', undefined]) {
      expect(dup(charged('kafka'), problemId)).toHaveLength(0);
    }
  });

  it('the problems that ask for exactly-once are the ones tagged idempotency', () => {
    const tagged = [...listProblems(), ...listArchivedProblems()].filter((p) => p.tags.includes('idempotency')).map((p) => p.id).sort();
    expect([...EXACTLY_ONCE_PROBLEMS].sort()).toEqual(tagged);
  });
});
