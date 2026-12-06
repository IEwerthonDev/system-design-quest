import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentConfig } from '../schema/architecture-graph';
import { design, e, kafka, mq, n, nosql, sql, worker, ws } from '../missions/fichas/kit';
import { M2_CELEBRITY_MESSAGES } from '../missions/fichas/m2-news-feed';
import { CELEBRITY_WINDOW_SECONDS, getMissionEvent } from '../resilience/mission-events';
import { analyzeTopology } from './analyze-topology';
import { evaluateSimulation } from './evaluate-simulation';
import { capacityOf, effectiveShards, hotShardShare } from './node-capacity';
import { nodeAvailability } from './request-paths';
import { profileOf, REDUNDANCY_CEILING } from './component-profiles';

const load = (g: ArchitectureGraph, rps: number, readRatio: number, extra: object = {}): ArchitectureGraph => ({
  ...g,
  simulation: { running: false, speed: 1, traffic: 1, readRatio, rps, readRps: (rps * readRatio) / 100, writeRps: (rps * (100 - readRatio)) / 100, ...extra },
});

describe('a balancing algorithm creates no capacity', () => {
  it.each(['round_robin', 'least_conn', 'ip_hash'] as const)('%s: the balancer and the fleet behind it hold the same load', (algorithm) => {
    const lb: ComponentConfig = { kind: 'lb', algorithm, healthCheck: true };
    expect(capacityOf(n('lb', 'load_balancer', 1, lb))).toEqual(capacityOf(n('lb', 'load_balancer', 1, { kind: 'lb', algorithm: 'round_robin', healthCheck: true })));
  });

  it('least_conn only helps the tail when one instance is slow', () => {
    const fleet = (algorithm: 'round_robin' | 'least_conn') =>
      load(design([n('c', 'client_web'), n('lb', 'load_balancer', 1, { kind: 'lb', algorithm, healthCheck: true }), n('app', 'app_server', 4)], [e('c', 'lb'), e('lb', 'app')]), 4_000, 100);
    const healthy = (a: 'round_robin' | 'least_conn') => evaluateSimulation(fleet(a));
    expect(healthy('least_conn').runtime.app).toEqual(healthy('round_robin').runtime.app);
    const slow = (a: 'round_robin' | 'least_conn') => evaluateSimulation(fleet(a), { eventId: 'instance_slow', targetNodeId: 'app' });
    expect(slow('least_conn').p99LatencyMs).toBeLessThan(slow('round_robin').p99LatencyMs);
    expect(slow('least_conn').runtime.app!.capacityRps).toBe(slow('round_robin').runtime.app!.capacityRps);
  });
});

describe('a fan-out limit generates no throughput', () => {
  it('gateway capacity is fixed per node in messages per second, whatever the limit', () => {
    const cap = (limit: number) => capacityOf(n('ws', 'websocket_gateway', 2, { kind: 'ws', fanOutLimit: limit, stickySessions: true })).writeRps;
    expect(cap(10)).toBe(cap(1_000_000));
  });

  it('messages delivered = messages × recipients, and the limit caps the recipients', () => {
    const chat = (limit: number) =>
      load(
        design([n('c', 'client_web'), n('app', 'app_server', 4), n('ws', 'websocket_gateway', 4, { ...ws(), fanOutLimit: limit } as ComponentConfig)], [e('c', 'app'), e('app', 'ws')]),
        100,
        0,
        { fanOut: [{ from: 'app_server', to: 'websocket_gateway', factor: 50 }] },
      );
    expect(evaluateSimulation(chat(10_000)).edgeRps['app-ws']).toBe(100 * 50);
    expect(evaluateSimulation(chat(20)).edgeRps['app-ws']).toBe(100 * 20);
  });
});

describe('shard skew: hot share h = 1/S + skew × (1 − 1/S), capacity = per shard × min(S, 1/h)', () => {
  it('one shard is never hurt by skew', () => {
    expect(hotShardShare(1, 0.9)).toBe(1);
    expect(effectiveShards(1, 0.9)).toBe(1);
    const cap = (skew: number) => capacityOf(n('db', 'sql_db', 1, { ...sql(1, 1), keySkew: skew } as ComponentConfig)).writeRps;
    expect(cap(90)).toBe(cap(0));
  });

  it('with no skew S shards are worth S; with full skew they are worth one', () => {
    expect(effectiveShards(8, 0)).toBe(8);
    expect(effectiveShards(8, 1)).toBe(1);
    expect(hotShardShare(4, 0.2)).toBeCloseTo(0.4, 10);
    expect(effectiveShards(4, 0.2)).toBeCloseTo(2.5, 10);
  });

  it('adding shards under skew gives less and less: the hot shard is the ceiling', () => {
    const cap = (shards: number) => capacityOf(n('db', 'sql_db', 1, { ...sql(shards, 1), keySkew: 30 } as ComponentConfig)).writeRps;
    expect(cap(4)).toBeLessThan(cap(2) * 2);
    expect(cap(64)).toBeLessThan(cap(1) / 0.3);
    expect(cap(64)).toBeGreaterThan(cap(4));
  });
});

describe('Kafka: parallelism = min(consumers, partitions)', () => {
  const stream = (workers: number, partitions: number, queue: 'kafka' | 'message_queue' = 'kafka') =>
    load(
      design(
        [n('c', 'client_web'), n('app', 'app_server', 4), n('q', queue, 1, queue === 'kafka' ? kafka(partitions) : mq(partitions)), n('w', 'worker', workers, worker(4, true))],
        [e('c', 'app'), e('app', 'q'), e('q', 'w')],
      ),
      2_000,
      0,
    );

  it('100 workers on a 3-partition topic consume like 3', () => {
    const many = evaluateSimulation(stream(100, 3));
    const three = evaluateSimulation(stream(3, 3));
    expect(many.runtime.w!.capacityRps).toBe(three.runtime.w!.capacityRps);
    expect(many.runtime.w!.capacityRps).toBe(300);
    expect(many.runtime.q!.queueLagSeconds).toBeGreaterThan(0);
  });

  it('more partitions put the idle workers to work', () => {
    const wide = evaluateSimulation(stream(100, 100));
    expect(wide.runtime.w!.capacityRps).toBe(10_000);
    expect(wide.runtime.q!.queueLagSeconds).toBe(0);
  });

  it('idle workers still cost money', () => {
    expect(evaluateSimulation(stream(100, 3)).costByNode!.w).toBe(evaluateSimulation(stream(100, 100)).costByNode!.w);
  });

  it('a queue without partitions has no such limit', () => {
    expect(evaluateSimulation(stream(100, 3, 'message_queue')).runtime.w!.capacityRps).toBe(10_000);
  });
});

describe('NoSQL keeps three copies everywhere in the engine', () => {
  it('SINGLE_PRIMARY fires for a lone SQL primary and never for the replicated NoSQL', () => {
    const with_ = (type: 'sql_db' | 'nosql_db', cfg: ComponentConfig) =>
      analyzeTopology(load(design([n('c', 'client_web'), n('app', 'app_server', 3), n('db', type, 1, cfg)], [e('c', 'app'), e('app', 'db')]), 500, 80, { targetAvailability: 99.9 }));
    expect(with_('sql_db', sql(1, 1)).map((f) => f.code)).toContain('SINGLE_PRIMARY');
    expect(with_('nosql_db', nosql(1)).map((f) => f.code)).not.toContain('SINGLE_PRIMARY');
    const a = profileOf('nosql_db').instanceAvailability;
    expect(nodeAvailability(n('db', 'nosql_db', 1, nosql(1)), 'read', true)).toBeCloseTo(Math.min(REDUNDANCY_CEILING, 3 * a * a - 2 * a * a * a), 12);
  });
});

describe('the giant account event matches the mission sheet', () => {
  it('10 million timelines within 5 s are 2 million writes per second', () => {
    expect(CELEBRITY_WINDOW_SECONDS).toBe(5);
    expect(M2_CELEBRITY_MESSAGES).toBe(10_000_000);
    expect(M2_CELEBRITY_MESSAGES / CELEBRITY_WINDOW_SECONDS).toBe(2_000_000);
    expect(getMissionEvent('celebrity_post')!.defaultMagnitude).toBe(M2_CELEBRITY_MESSAGES);
    expect(getMissionEvent('celebrity_post')!.descriptionPt).toContain('5 segundos');
  });
});
