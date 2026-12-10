import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import { normalizeGraph } from '../schema/normalize-graph';
import { assess, generateOffer } from './offer';
import { CURRENT_RULES_ID, getRuleset } from './rules';
import { initialRun, ROGUE_START_GRAPH } from './run';

const rules = getRuleset(CURRENT_RULES_ID)!;

/** Start drawing + an in-memory queue behind the app with one worker that cannot keep up: the queue only backs up. */
function laggingQueue(): ArchitectureGraph {
  const g = structuredClone(ROGUE_START_GRAPH);
  const app = g.nodes.find((n) => n.type === 'app_server')!;
  g.nodes.push(
    { id: 'q', type: 'message_queue', label: 'Fila', position: { x: 600, y: 200 }, config: { kind: 'mq', durability: 'memory', partitionCount: 3, delivery: 'at_least_once' } },
    { id: 'w', type: 'worker', label: 'Worker', replicas: 1, position: { x: 800, y: 200 }, config: { kind: 'worker', concurrency: 4, dlq: true } },
  );
  g.edges.push({ id: 'app-q', from: app.id, to: 'q', direction: 'forward' }, { id: 'q-w', from: 'q', to: 'w', direction: 'forward' });
  return normalizeGraph(g);
}

function stateAt(seed: number, round: number) {
  const st = initialRun(seed, rules, 'free');
  return { ...st, round, lastPurseUse: 0, frozen: false, rerolls: 0, unlocked: [...new Set([...st.unlocked, 'message_queue' as const, 'worker' as const])] };
}

/* Mãos do ruleset v3 antes da AD-141 (6afd3e6), para este desenho. */
const BEFORE: Record<string, string[]> = {
  '1/4': ['missing_index/1@sql', 'flaky_link/1@app', 'memory_leak/1@app'],
  '1/5': ['latency_slo/1@null', 'memory_leak/1@app', 'traffic_surge/1@null'],
  '6/3': ['noisy_neighbor/1@app', 'bot_swarm/1@null', 'replica_lag/1@sql'],
  '6/5': ['latency_slo/1@null', 'az_outage/1@null', 'primary_failover/1@sql'],
  '8/4': ['latency_slo/1@null', 'primary_failover/1@sql', 'bot_swarm/1@null'],
};

describe('Ultimato v3: fila que só acumula lag segue contando como gargalo nas mãos (AD-083, AD-141)', () => {
  const graph = laggingQueue();

  it('a mesma corrida dá as mesmas cartas de antes da AD-141', () => {
    for (const [key, hand] of Object.entries(BEFORE)) {
      const [seed, round] = key.split('/').map(Number) as [number, number];
      const offer = generateOffer(graph, stateAt(seed, round), rules, { preview: false });
      expect(offer.cards.map((c) => `${c.curseId}/${c.tier}@${c.targetNodeId}`), key).toEqual(hand);
    }
  });

  it('o rogue vê a fila como BOTTLENECK, mesmo com o motor marcando só lag', () => {
    const a = assess(graph, stateAt(1, 2), rules);
    expect(a.base.backingUp).toContain('q');
    expect(a.findings.filter((f) => f.code === 'BOTTLENECK').flatMap((f) => f.nodeIds)).toEqual(expect.arrayContaining(['q', 'w']));
  });
});
