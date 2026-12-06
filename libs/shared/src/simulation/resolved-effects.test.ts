import { describe, expect, it } from 'vitest';
import { MISSION_FIXTURES } from '../missions/fichas';
import { resolveChaosEffects } from '../resilience/chaos-modifiers';
import { listChaosEvents } from '../resilience/failure-catalog';
import { normalizeGraph } from '../schema/normalize-graph';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import { evaluateSimulation } from './evaluate-simulation';

const fixtures: ArchitectureGraph[] = ['url-shortener/great', 'news-feed/great', 'delivery-app/ok'].map((k) => MISSION_FIXTURES[k]!);

describe('evaluateSimulation with resolved effects', () => {
  it('gives the same result for a chaos context and its resolved effects, for every catalogue event in three fixtures', () => {
    const events = listChaosEvents();
    expect(events.length).toBeGreaterThanOrEqual(18);
    for (const g of fixtures) {
      const target = normalizeGraph(g).nodes.find((n) => n.type === 'app_server' || n.type === 'sql_db')?.id;
      for (const ev of events) {
        const ctx = { eventId: ev.id, targetNodeId: target };
        expect(evaluateSimulation(g, resolveChaosEffects(g, ctx))).toEqual(evaluateSimulation(g, ctx));
      }
    }
  });
});

describe('costByNode', () => {
  it('sums to the monthly cost within one dollar in five fixtures', () => {
    for (const key of ['url-shortener/great', 'rate-limiter/great', 'chat-system/ok', 'news-feed/great', 'delivery-app/great']) {
      const ev = evaluateSimulation(MISSION_FIXTURES[key]!, null);
      const sum = Object.values(ev.costByNode ?? {}).reduce((s, v) => s + v, 0);
      expect(Math.abs(Math.round(sum) - ev.monthlyCostUsd)).toBeLessThanOrEqual(1);
      expect(Object.keys(ev.costByNode ?? {}).sort()).toEqual(normalizeGraph(MISSION_FIXTURES[key]!).nodes.map((n) => n.id).sort());
    }
  });
});
