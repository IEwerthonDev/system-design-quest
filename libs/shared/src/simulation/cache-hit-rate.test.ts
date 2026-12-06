import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, CacheConfig, CdnConfig } from '../schema/architecture-graph';
import { cache, design, e, n, sql } from '../missions/fichas/kit';
import { normalizeGraph } from '../schema/normalize-graph';
import { cacheHitRate, cacheMonthlyCostUsd, cdnHitRate, ttlFreshness, zipfCoverage } from './cache-hit-rate';
import { evaluateSimulation } from './evaluate-simulation';
import { capacityOf } from './node-capacity';

function readThrough(memoryGb: number, ttlSeconds = 3600, workingSetKeys?: number): ArchitectureGraph {
  const g = design(
    [n('client', 'client_web'), n('app', 'app_server', 8), n('cache', 'cache_redis', 1, cache(memoryGb, { ttlSeconds })), n('db', 'sql_db', 1, sql(1, 3))],
    [e('client', 'app'), e('app', 'cache'), e('cache', 'db')],
  );
  return { ...g, simulation: { running: false, speed: 1, traffic: 1, readRatio: 100, rps: 8_000, readRps: 8_000, writeRps: 0, ...(workingSetKeys ? { workingSetKeys } : {}) } };
}

const hitOf = (g: ArchitectureGraph) => (normalizeGraph(g).nodes.find((x) => x.id === 'cache')!.config as CacheConfig).hitRate;

describe('cache hit rate is a result of memory, working set and TTL', () => {
  it('Zipf: the K hottest of N keys take ln K ÷ ln N of the reads, between 0 and 1', () => {
    expect(zipfCoverage(1_000, 1_000_000)).toBeCloseTo(0.5, 10);
    expect(zipfCoverage(0, 1_000_000)).toBe(0);
    expect(zipfCoverage(5_000_000, 1_000_000)).toBe(1);
    for (const k of [1, 10, 1e3, 1e6, 1e9]) {
      const h = zipfCoverage(k, 1e8);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(1);
    }
  });

  it('more memory holds more keys and raises the hit rate, with diminishing returns', () => {
    const rates = [1, 4, 16, 64].map((gb) => cacheHitRate({ maxMemoryGb: gb }).hitRate);
    expect(rates).toEqual([...rates].sort((a, b) => a - b));
    expect(rates[1]! - rates[0]!).toBeCloseTo(rates[3]! - rates[2]!, 2);
    expect(rates[1]).toBeCloseTo(0.818, 3);
  });

  it('a bigger working set lowers the hit rate of the same cache', () => {
    expect(hitOf(readThrough(4, 3600, 1_000_000_000))).toBeLessThan(hitOf(readThrough(4, 3600, 10_000_000)));
    expect(hitOf(readThrough(4, 3600, 1_000_000))).toBeCloseTo(99.2, 1);
  });

  it('a short TTL expires entries early: fresh share = TTL ÷ (TTL + 30 s)', () => {
    expect(ttlFreshness(30)).toBe(0.5);
    expect(hitOf(readThrough(4, 30))).toBeCloseTo(hitOf(readThrough(4, 86_400)) / 2, 0);
    expect(cdnHitRate(60)).toBeLessThan(cdnHitRate(3600));
  });

  it('the hit rate on the node is always the derived one, whatever was typed in', () => {
    const g = readThrough(4);
    const typed = { ...g, nodes: g.nodes.map((x) => (x.id === 'cache' ? { ...x, config: { ...(x.config as CacheConfig), hitRate: 99.9 } } : x)) };
    expect(hitOf(typed)).toBe(hitOf(g));
    const cdn = normalizeGraph(design([n('cdn', 'cdn', 1, { kind: 'cdn', hitRate: 12, ttlSeconds: 3600, edgeRegions: 8 })], [])).nodes[0]!.config as CdnConfig;
    expect(cdn.hitRate).toBe(98.2);
  });

  it('the database only sees the misses: more cache memory, less database load', () => {
    const small = evaluateSimulation(readThrough(1));
    const large = evaluateSimulation(readThrough(64));
    expect(large.runtime.db!.servedRps).toBeLessThan(small.runtime.db!.servedRps / 5);
    expect(small.runtime.db!.servedRps).toBe(Math.round(8_000 * (1 - hitOf(readThrough(1)) / 100)));
  });
});

describe('memory moves cost and hit rate, never throughput', () => {
  it('cache throughput is the same with 1 GB or 1,024 GB', () => {
    expect(capacityOf(n('c', 'cache_redis', 1, cache(1)))).toEqual(capacityOf(n('c', 'cache_redis', 1, cache(1024))));
  });

  it('the bill grows by the GB', () => {
    expect(cacheMonthlyCostUsd(64) - cacheMonthlyCostUsd(4)).toBe(60 * 12);
    const cost = (gb: number) => evaluateSimulation(readThrough(gb)).costByNode!.cache!;
    expect(cost(64)).toBeGreaterThan(cost(4) * 8);
  });
});
