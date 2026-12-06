import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import { design, e, mq, n, worker } from '../missions/fichas/kit';
import { COMPONENT_PROFILES } from './component-profiles';
import { evaluateSimulation } from './evaluate-simulation';
import { capacityOf, serversOf, workerRpsPerReplica } from './node-capacity';
import { FULL_QUEUE_SERVICE_TIMES, meanWaitMs } from './queueing';

function queueGraph(workers: number, concurrency: number, messagesPerSec: number): ArchitectureGraph {
  const g = design(
    [n('client', 'client_web'), n('app', 'app_server', 4), n('q', 'message_queue', 1, mq(12)), n('w', 'worker', workers, worker(concurrency, true))],
    [e('client', 'app'), e('app', 'q'), e('q', 'w')],
  );
  return { ...g, simulation: { running: false, speed: 1, traffic: 1, readRatio: 0, rps: messagesPerSec, readRps: 0, writeRps: messagesPerSec } };
}

describe("Little's Law: throughput = concurrency ÷ service time", () => {
  it('a worker with 40 ms jobs and concurrency 4 delivers 100 jobs/s per replica', () => {
    expect(COMPONENT_PROFILES.worker.readServiceMs).toBe(40);
    expect(workerRpsPerReplica(4, 40)).toBe(100);
    expect(capacityOf(n('w', 'worker', 3, worker(4, true))).writeRps).toBe(300);
  });

  it('doubling concurrency doubles a worker, and no other knob changes it', () => {
    expect(capacityOf(n('w', 'worker', 1, worker(8, true))).writeRps).toBe(200);
    expect(capacityOf(n('w', 'worker', 1, worker(8, false))).writeRps).toBe(200);
  });

  it('a queue fed 150 msgs/s lags with one default worker and drains with two', () => {
    expect(evaluateSimulation(queueGraph(1, 4, 150)).runtime.q!.queueLagSeconds).toBeGreaterThan(0);
    expect(evaluateSimulation(queueGraph(2, 4, 150)).runtime.q!.queueLagSeconds).toBe(0);
  });
});

describe("Little's Law: servers in parallel = capacity × service time", () => {
  it.each([
    ['app_server', 2_000, 12, 24],
    ['sql_db reads', 5_000, 2, 10],
    ['load_balancer', 50_000, 0.5, 25],
    ['a slow single-threaded node', 10, 100, 1],
  ])('%s: %i rps × %f ms → c = %i', (_name, capacity, serviceMs, servers) => {
    expect(serversOf(capacity, serviceMs)).toBe(servers);
  });

  it('every profile is coherent: capacity × service time is at least one server', () => {
    for (const [type, p] of Object.entries(COMPONENT_PROFILES)) {
      if (!Number.isFinite(p.readCapacityRps) || p.readServiceMs <= 0) continue;
      expect((p.readCapacityRps * p.readServiceMs) / 1000, type).toBeGreaterThanOrEqual(1);
    }
  });

  it('at 80 % load a pool of 24 servers barely queues, while a single server waits four service times', () => {
    expect(meanWaitMs(12, 0.8, 24)).toBeLessThan(1);
    expect(meanWaitMs(12, 0.8, 1)).toBeCloseTo(48, 0);
  });

  it('a saturated node holds a full queue whatever its size', () => {
    expect(meanWaitMs(12, 1, 24)).toBe(12 * FULL_QUEUE_SERVICE_TIMES);
    expect(meanWaitMs(12, 1.5, 1)).toBe(12 * FULL_QUEUE_SERVICE_TIMES);
  });
});
