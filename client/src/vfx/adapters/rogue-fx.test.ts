import { describe, expect, it } from 'vitest';
import { applyRunCommand, CURRENT_RULES_ID, getRuleset, initialRun, ROGUE_START_GRAPH, type RunEvent, type RunState } from '@sdq/shared';
import type { RogueChange, RogueController } from '../../rogue/rogue-controller';
import type { FxEvent } from '../fx-events';
import { mountRogueFx, woundCauses } from './rogue-fx';

const rules = getRuleset(CURRENT_RULES_ID)!;

function sealed(): RunState {
  const step = applyRunCommand(initialRun(123, rules), { kind: 'seal', graph: ROGUE_START_GRAPH });
  if (!step.ok) throw new Error(step.code);
  return step.state;
}

/** The first wave of seed 123, rewritten as a wound with the given damage parts. */
function wounded(parts: { budget: number; p99: number; cost: number }, taken: number, peakPct: number): RunState {
  const state = sealed();
  const record = state.rounds[0]!;
  const total = parts.budget + parts.p99 + parts.cost;
  return { ...state, rounds: [{ ...record, damage: taken, wave: { ...record.wave, outcome: 'wounded', damage: { ...parts, total }, peakNodeId: 'app', peakPct } }] };
}

function harness(start: RunState) {
  let listener: ((c: RogueChange) => void) | null = null;
  const controller = { state: () => start, workingGraph: () => ROGUE_START_GRAPH, subscribe: (fn: (c: RogueChange) => void) => ((listener = fn), () => (listener = null)) } as unknown as RogueController;
  const out: FxEvent[] = [];
  const fx = mountRogueFx({ controller, emit: (e) => out.push(e), doc: document });
  const push = (state: RunState, events: RunEvent[] = [], cause: RogueChange['cause'] = 'seal'): void => listener?.({ state, events, cause });
  return { out, push, fx };
}

describe('rogue-fx', () => {
  it('a ferida lista cada parte do dano, da maior para a menor, e ignora as que não tiraram nada', () => {
    expect(woundCauses({ budget: 15, p99: 0, cost: 5 })).toEqual([
      { cause: 'errors', damage: 15 },
      { cause: 'cost', damage: 5 },
    ]);
    expect(woundCauses({ budget: 0, p99: 10, cost: 25 }).map((c) => c.cause)).toEqual(['cost', 'latency']);
    expect(woundCauses({ budget: 0, p99: 0, cost: 0 })).toEqual([]);
  });

  it('onda que fere por erro e custo: aponta o nó que cedeu e diz quanto o Rollback segurou', () => {
    const h = harness(initialRun(123, rules));
    h.push(wounded({ budget: 15, p99: 0, cost: 5 }, 0, 132));
    const hurt = h.out.find((e) => e.kind === 'rogue.wave.wounded');
    expect(hurt).toMatchObject({ round: 1, damage: 0, absorbed: 20, culprit: 'app', culpritLabel: 'App Server', pct: 132 });
    expect(hurt && 'causes' in hurt ? hurt.causes.map((c) => c.cause) : []).toEqual(['errors', 'cost']);
    h.fx.destroy();
  });

  it('ferida só de custo não culpa nenhum nó do tabuleiro', () => {
    const h = harness(initialRun(123, rules));
    h.push(wounded({ budget: 0, p99: 0, cost: 5 }, 5, 140));
    expect(h.out.find((e) => e.kind === 'rogue.wave.wounded')).toMatchObject({ culprit: null, culpritLabel: null, absorbed: 0 });
    h.fx.destroy();
  });

  it('a relíquia vem depois do resultado da onda', () => {
    const h = harness(initialRun(123, rules));
    h.push(sealed(), [{ type: 'RelicGained', relicId: 'circuit_breaker' } as RunEvent]);
    const kinds = h.out.map((e) => e.kind);
    expect(kinds.indexOf('rogue.wave.cleared')).toBeGreaterThan(-1);
    expect(kinds.indexOf('rogue.relic.gained')).toBeGreaterThan(kinds.indexOf('rogue.wave.cleared'));
    h.fx.destroy();
  });
});
