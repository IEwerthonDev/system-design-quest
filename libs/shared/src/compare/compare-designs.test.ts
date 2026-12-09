import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import { getProblem } from '../problems/index';
import { compareDesigns, resolveCompareWorkload } from './compare-designs';

const n = (id: string, type: ComponentNode['type'], extra: Partial<ComponentNode> = {}): ComponentNode =>
  ({ id, type, label: id, replicas: 1, position: { x: 0, y: 0 }, ...extra }) as ComponentNode;
const e = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, direction: 'forward' as const });

const withoutCache: ArchitectureGraph = {
  nodes: [n('client', 'client_web'), n('lb', 'load_balancer'), n('app', 'app_server', { replicas: 8, label: 'App Server' }), n('db', 'sql_db', { label: 'Postgres' })],
  edges: [e('client', 'lb'), e('lb', 'app'), e('app', 'db')],
  simulation: { running: false, speed: 1, traffic: 1, readRatio: 80 },
};
const withCache: ArchitectureGraph = {
  nodes: [...withoutCache.nodes, n('cache', 'cache_redis', { label: 'Redis', config: { kind: 'cache', hitRate: 90, eviction: 'lru', maxMemoryGb: 4 } })],
  edges: [e('client', 'lb'), e('lb', 'app'), e('app', 'cache'), e('cache', 'db')],
  simulation: { running: true, speed: 5, traffic: 5, readRatio: 20 },
};
const workload = { readRps: 6000, writeRps: 60 };
const shortener = getProblem('url-shortener')!;

describe('compareDesigns (F2)', () => {
  it('AC3: a design compared with itself ties on every row', () => {
    const c = compareDesigns(withoutCache, withoutCache, { workload, locale: 'pt-BR', problem: shortener });
    expect(Object.values(c.better).every((v) => v === 'tie')).toBe(true);
  });

  it('AC4: a cache in B wins on read p99 and headroom when the DB was the bottleneck, and is not cheaper', () => {
    const c = compareDesigns(withoutCache, withCache, { workload, locale: 'pt-BR' });
    expect(c.a.bottleneckLabel).toBe('Postgres');
    expect(c.better.readP99).toBe('b');
    expect(c.better.headroomFactor).toBe('b');
    expect(['a', 'tie']).toContain(c.better.monthlyCostUsd);
  });

  it('AC5: both sides use the identical workload; A’s slider does not move B', () => {
    const c1 = compareDesigns(withoutCache, withCache, { workload, locale: 'en' });
    const slid = { ...withoutCache, simulation: { running: true, speed: 2, traffic: 5, readRatio: 50, rps: 80_000 } };
    const c2 = compareDesigns(slid, withCache, { workload, locale: 'en' });
    expect(c1.workload).toEqual(workload);
    expect(c2.b).toEqual(c1.b);
    expect(c2.a).toEqual(c1.a);
  });

  it('carries judge scores and prefers the higher one', () => {
    const c = compareDesigns(withoutCache, withCache, { workload, locale: 'en', judged: { a: 72, b: 88 } });
    expect(c.a.judgeScore).toBe(72);
    expect(c.better.judgeScore).toBe('b');
  });

  it('resolves the workload: budget load, else the quest mix at the current traffic, else the slider', () => {
    expect(resolveCompareWorkload(getProblem('pastebin')!, undefined)).toEqual(getProblem('pastebin')!.costBudget!.workload);
    const mix = resolveCompareWorkload({ ...shortener, costBudget: undefined }, { running: false, speed: 1, traffic: 3, readRatio: 50 });
    expect(mix.readRps + mix.writeRps).toBe(8000);
    expect(mix.readRps).toBeGreaterThan(mix.writeRps * 9);
    expect(resolveCompareWorkload(undefined, { running: false, speed: 1, traffic: 1, readRatio: 80 })).toEqual({ readRps: 400, writeRps: 100 });
  });
});
