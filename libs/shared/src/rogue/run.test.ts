import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import { countsAsTimed, getBoon } from './boons';
import { getCurse } from './curses';
import { buildPrereqContext, matches } from './prereq';
import { ROGUE_RULES_V2 as R } from './rules';
import { applyRunCommand, initialRun, ROGUE_START_GRAPH, startRun, type RunCommand, type RunState, type RunStep } from './run';
import { CACHED } from './test-graphs';

function ok(step: RunStep): Extract<RunStep, { ok: true }> {
  if (!step.ok) throw new Error(`rejected: ${step.code} ${step.detail ?? ''}`);
  return step;
}

function code(step: RunStep): string | null {
  return step.ok ? null : step.code;
}

function invariants(s: RunState): void {
  expect(s.integrity.value).toBeGreaterThanOrEqual(0);
  expect(s.integrity.value).toBeLessThanOrEqual(s.integrity.max);
  if (s.integrity.value === 0) expect([s.status, s.result]).toEqual(['ended', 'broken']);
  expect(s.status === 'crossroads').toBe(s.offer != null);
  expect(s.status === 'blessing').toBe(s.boonOffer != null);
  expect(s.boonOffersMade).toBeLessThanOrEqual(3);
  expect(new Set(s.boons.map((b) => b.boonId)).size).toBe(s.boons.length);
  expect(s.boons.filter((b) => countsAsTimed(getBoon(b.boonId)!)).length).toBeLessThanOrEqual(2);
  expect(new Set(s.curses.map((c) => c.curseId)).size).toBe(s.curses.length);
  for (const c of s.curses) expect(c.tier).toBeLessThanOrEqual(getCurse(c.curseId)!.maxTier);
  if (s.lastGraph) {
    for (const n of s.lastGraph.nodes) expect(s.unlocked).toContain(n.type);
    const ctx = buildPrereqContext(s.lastGraph);
    for (const c of s.curses) if (c.since < s.round || s.status !== 'building') expect(matches(getCurse(c.curseId)!.prereq.anchor, ctx)).toBe(true);
  }
  if (s.status !== 'ended') expect(s.rounds.length).toBe(s.round - (s.status === 'building' ? 1 : 0));
}

const seal = (graph: ArchitectureGraph = ROGUE_START_GRAPH): RunCommand => ({ kind: 'seal', graph });

/** Plays rounds with the cached drawing, always picking the first card. */
function playUntil(seed: number, stop: (s: RunState) => boolean): RunState {
  let s = initialRun(seed, R);
  s = { ...s, unlocked: [...s.unlocked, 'cache_redis'] };
  while (s.status !== 'ended' && !stop(s)) {
    const step = s.status === 'crossroads'
      ? applyRunCommand(s, { kind: 'choose', index: 0, offered: s.offer!.cards.map((c) => c.curseId) })
      : s.status === 'blessing'
        ? applyRunCommand(s, { kind: 'bless', index: 0, offered: s.boonOffer!.cards.map((c) => c.boonId) })
        : applyRunCommand(s, seal(CACHED));
    s = ok(step).state;
    invariants(s);
  }
  return s;
}

describe('initialRun', () => {
  it('starts at round 1 with Integrity 100, the six starting types and the start event', () => {
    const { state, events } = startRun(123, R, 'daily', '2026-12-05');
    expect(state).toMatchObject({ round: 1, status: 'building', integrity: { value: 100, max: 100 }, spoils: 0, curses: [], relics: [], mode: 'daily', dailyDate: '2026-12-05' });
    expect(state.unlocked).toEqual(['client_web', 'client_mobile', 'dns', 'load_balancer', 'app_server', 'sql_db']);
    expect(events).toEqual([{ type: 'RunStarted', seed: 123, mode: 'daily', rules: 'v2' }]);
    expect(ROGUE_START_GRAPH.nodes.map((n) => [n.type, n.replicas])).toEqual([['client_web', 1], ['load_balancer', 1], ['app_server', 3], ['sql_db', 1]]);
    expect(ROGUE_START_GRAPH.nodes.find((n) => n.type === 'sql_db')!.config).toMatchObject({ replicationFactor: 2 });
    invariants(state);
  });
});

describe('seal', () => {
  it('rejects a locked component and a drawing that breaks a bound anchor', () => {
    const s = initialRun(1, R);
    expect(code(applyRunCommand(s, seal(CACHED)))).toBe('LOCKED_COMPONENT');
    const bound: RunState = { ...s, unlocked: [...s.unlocked, 'cache_redis'], curses: [{ curseId: 'cache_stampede', tier: 1, targetNodeId: 'cache', since: 2 }] };
    expect(code(applyRunCommand(bound, seal(ROGUE_START_GRAPH)))).toBe('BOUND_ANCHOR_BROKEN');
    expect(ok(applyRunCommand(bound, seal(CACHED))).state.round).toBe(2);
  });

  it('rejects malformed and oversized drawings', () => {
    const s = initialRun(1, R);
    expect(code(applyRunCommand(s, { kind: 'seal', graph: null as never }))).toBe('INVALID_GRAPH');
    expect(code(applyRunCommand(s, { kind: 'seal', graph: { nodes: [{ id: 'a', type: 'app_server' }], edges: [{ id: 'x', from: 'a', to: 'ghost' }] } as never }))).toBe('INVALID_GRAPH');
    const huge = { nodes: Array.from({ length: 201 }, (_, i) => ({ id: `n${i}`, type: 'app_server', label: '', position: { x: 0, y: 0 } })), edges: [] };
    expect(code(applyRunCommand(s, { kind: 'seal', graph: huge as never }))).toBe('GRAPH_TOO_LARGE');
  });

  it('emits sealed, resolved and integrity events in order and opens the crossroads at the end of round 2', () => {
    const r1 = ok(applyRunCommand(initialRun(9, R), seal()));
    expect(r1.events.map((e) => e.type)).toEqual(['RoundSealed', 'WaveResolved']);
    expect(r1.state.spoils).toBe(100);
    const r2 = ok(applyRunCommand(r1.state, seal()));
    expect(r2.events.map((e) => e.type)).toEqual(['RoundSealed', 'WaveResolved', 'OfferPresented']);
    expect(r2.state.status).toBe('crossroads');
    expect(r2.state.offer!.cards).toHaveLength(3);
    invariants(r2.state);
  });

  it('a wounded wave hurts Integrity; at 0 the run breaks keeping 25 % of the spoils', () => {
    const s: RunState = { ...initialRun(3, R), round: 4, spoils: 1001, integrity: { value: 30, max: 100 } };
    const step = ok(applyRunCommand(s, seal()));
    expect(step.events.map((e) => e.type)).toEqual(['RoundSealed', 'WaveResolved', 'IntegrityChanged', 'RunBroken']);
    expect(step.state).toMatchObject({ status: 'ended', result: 'broken', integrity: { value: 0 } });
    expect(step.state.finalScore).toBe(Math.floor(step.state.spoils / 4));
    expect(code(applyRunCommand(step.state, seal()))).toBe('RUN_ENDED');
    expect(code(applyRunCommand(step.state, { kind: 'cashout' }))).toBe('RUN_ENDED');
  });

  it('round 10 with Integrity left is a victory worth 1.5 × the spoils', () => {
    const s: RunState = { ...initialRun(3, R), round: 10, spoils: 5000, integrity: { value: 500, max: 500 } };
    const step = ok(applyRunCommand(s, seal()));
    expect(step.state.result).toBe('victory');
    expect(step.state.finalScore).toBe(Math.floor(step.state.spoils * 1.5));
    expect(step.events[step.events.length - 1]!.type).toBe('RunCompleted');
  });
});

describe('crossroads', () => {
  const atCrossroads = () => playUntil(17, (s) => s.status === 'crossroads');

  it('choose with a hand different from the recalculated one is OFFER_MISMATCH; bad index is INVALID_INDEX', () => {
    const s = atCrossroads();
    const ids = s.offer!.cards.map((c) => c.curseId);
    expect(code(applyRunCommand(s, { kind: 'choose', index: 0, offered: [ids[1]!, ids[0]!, ids[2]!] }))).toBe('OFFER_MISMATCH');
    expect(code(applyRunCommand(s, { kind: 'choose', index: 3, offered: ids }))).toBe('INVALID_INDEX');
    expect(code(applyRunCommand(s, seal()))).toBe('NOT_BUILDING');
  });

  it('choose binds the curse with its tier and target, grants the reward and starts the next round', () => {
    const s = atCrossroads();
    const card = s.offer!.cards[1]!;
    const step = ok(applyRunCommand(s, { kind: 'choose', index: 1, offered: s.offer!.cards.map((c) => c.curseId) }));
    expect(step.events.slice(0, 2).map((e) => e.type)).toEqual(['CurseBound', 'RewardGranted']);
    expect(step.state.curses).toContainEqual({ curseId: card.curseId, tier: card.tier, targetNodeId: card.targetNodeId, since: 2 });
    expect(step.state).toMatchObject({ status: 'building', round: 3, offer: null });
    if (card.reward.kind === 'treasure') expect(step.state.bonusCapUsd).toBe(card.reward.usd);
    if (card.reward.kind === 'rune') expect(step.state.unlocked).toContain(card.reward.type);
    if (card.reward.kind === 'relic') expect(step.state.relics.map((r) => r.relicId)).toContain(card.reward.relicId);
  });

  it('cash out at the seal ends the run with the spoils as the score', () => {
    const s = atCrossroads();
    const step = ok(applyRunCommand(s, { kind: 'cashout' }));
    expect(step.state).toMatchObject({ status: 'ended', result: 'cashout', finalScore: s.spoils });
    expect(step.events).toEqual([{ type: 'CashedOut', round: 2, score: s.spoils }]);
    expect(code(applyRunCommand(initialRun(1, R), { kind: 'cashout' }))).toBe('NOT_AT_CROSSROADS');
  });

  it('reroll needs the Fate die and works once per cycle with a fresh hand', () => {
    const s = atCrossroads();
    expect(code(applyRunCommand(s, { kind: 'reroll' }))).toBe('NO_REROLL');
    const withDie: RunState = { ...s, relics: [{ relicId: 'fate_die', since: 2, charges: null }] };
    const once = ok(applyRunCommand(withDie, { kind: 'reroll' }));
    expect(once.state.offer!.rerolls).toBe(1);
    expect(once.state.offerHistory[once.state.offerHistory.length - 1]).toEqual({ ids: s.offer!.cards.map((c) => c.curseId), chosen: null });
    expect(code(applyRunCommand(once.state, { kind: 'reroll' }))).toBe('NO_REROLL');
  });

  it('the Veto seal removes one active curse once', () => {
    const s: RunState = { ...initialRun(1, R), curses: [{ curseId: 'traffic_surge', tier: 1, targetNodeId: null, since: 2 }], relics: [{ relicId: 'veto_seal', since: 2, charges: 1 }] };
    const step = ok(applyRunCommand(s, { kind: 'useRelic', relicId: 'veto_seal', curseId: 'traffic_surge' }));
    expect(step.state.curses).toEqual([]);
    expect(code(applyRunCommand({ ...step.state, curses: s.curses }, { kind: 'useRelic', relicId: 'veto_seal', curseId: 'traffic_surge' }))).toBe('NO_RELIC');
  });

  it('a whole run keeps the aggregate invariants until it ends', () => {
    const end = playUntil(31, () => false);
    expect(end.status).toBe('ended');
    expect(end.finalScore).not.toBeNull();
  });
});
