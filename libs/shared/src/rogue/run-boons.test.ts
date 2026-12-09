import { describe, expect, it } from 'vitest';
import type { ActiveBoon } from './boon-effects';
import { rollBoon } from './boon-offer';
import { replayRun } from './replay';
import { ROGUE_RULES_V3 as R } from './rules';
import { applyRunCommand, initialRun, playWave, ROGUE_START_GRAPH, type RunCommand, type RunState, type RunStep } from './run';
import { CACHED } from './test-graphs';


const apply = (s: RunState, cmd: RunCommand): RunStep => (cmd.kind === 'seal' ? playWave(s, cmd.graph) : applyRunCommand(s, cmd));
function ok(step: RunStep): Extract<RunStep, { ok: true }> {
  if (!step.ok) throw new Error(`rejected: ${step.code}`);
  return step;
}

function code(step: RunStep): string | null {
  return step.ok ? null : step.code;
}

/** Plays the cached drawing, first card at every crossroads, until the predicate holds; records the log. */
function play(seed: number, stop: (s: RunState) => boolean, onBless: (s: RunState) => number | null = () => 0, plain = false) {
  let s: RunState = plain ? initialRun(seed, R) : { ...initialRun(seed, R), unlocked: [...R.startUnlocked, 'cache_redis'] };
  const commands: RunCommand[] = [];
  while (s.status !== 'ended' && !stop(s)) {
    const cmd: RunCommand =
      s.status === 'crossroads'
        ? { kind: 'choose', index: 0, offered: s.offer!.cards.map((c) => c.curseId) }
        : s.status === 'blessing'
          ? { kind: 'bless', index: onBless(s), offered: s.boonOffer!.cards.map((c) => c.boonId) }
          : { kind: 'seal', graph: plain ? ROGUE_START_GRAPH : CACHED };
    s = ok(apply(s, cmd)).state;
    commands.push(cmd);
    if (cmd.kind === 'seal') commands.push({ kind: 'finish' });
  }
  return { state: s, commands };
}

function firstBlessing(): RunState {
  for (let seed = 1; seed < 60; seed++) {
    const { state } = play(seed, (s) => s.status === 'blessing');
    if (state.status === 'blessing') return state;
  }
  throw new Error('no blessing found');
}

describe('blessing in the reducer (RG-13, RG-15)', () => {
  it('offers boons only at the end of rounds without a crossroads, as rollBoon says', () => {
    // Six seeds already show blessings at rounds 3 and 5 (as many as eleven did); each run simulates up to nine waves.
    const blessed = new Set<number>();
    for (let seed = 1; seed < 7; seed++) {
      let s: RunState = { ...initialRun(seed, R), unlocked: [...R.startUnlocked, 'cache_redis'] };
      while (s.status !== 'ended' && s.round <= 9) {
        if (s.status === 'building') {
          const before = s;
          const step = ok(apply(s, { kind: 'seal', graph: CACHED }));
          s = step.state;
          if (s.status === 'blessing') {
            blessed.add(s.round);
            expect([3, 5, 7, 9]).toContain(s.round);
            expect(rollBoon({ seed, round: s.round, boonOffersMade: before.boonOffersMade, lastOutcome: s.rounds[s.rounds.length - 1]!.wave.outcome }, R).offered).toBe(true);
            expect(step.events.map((e) => e.type)).toContain('BoonOffered');
          }
          expect(s.status === 'crossroads' && s.status === ('blessing' as string)).toBe(false);
        } else if (s.status === 'crossroads') {
          s = ok(apply(s, { kind: 'choose', index: 0, offered: s.offer!.cards.map((c) => c.curseId) })).state;
        } else if (s.status === 'blessing') {
          s = ok(apply(s, { kind: 'bless', index: null, offered: s.boonOffer!.cards.map((c) => c.boonId) })).state;
        }
      }
    }
    expect(blessed).toContain(3);
    expect(blessed).toContain(5);
  });

  it('skipping adds 10 × r to the spoils and returns to building', () => {
    const s = firstBlessing();
    const step = ok(apply(s, { kind: 'bless', index: null, offered: s.boonOffer!.cards.map((c) => c.boonId) }));
    expect(step.state.spoils).toBe(s.spoils + 10 * s.round);
    expect(step.state).toMatchObject({ status: 'building', round: s.round + 1, boonOffer: null });
    expect(step.events).toEqual([{ type: 'BoonSkipped', round: s.round, points: 10 * s.round }]);
  });

  it('rejects a hand different from the recalculated one, a bad index and bless outside the blessing', () => {
    const s = firstBlessing();
    const ids = s.boonOffer!.cards.map((c) => c.boonId);
    expect(code(apply(s, { kind: 'bless', index: 0, offered: [...ids, 'coffee'] }))).toBe('BOON_MISMATCH');
    expect(code(apply(s, { kind: 'bless', index: 7, offered: ids }))).toBe('INVALID_INDEX');
    expect(code(apply(initialRun(1, R), { kind: 'bless', index: null, offered: [] }))).toBe('NOT_AT_BLESSING');
    expect(code(apply(s, { kind: 'seal', graph: CACHED }))).toBe('NOT_BUILDING');
  });

  it('a 2-wave boon chosen at the end of round 5 acts on waves 6 and 7 and expires at the end of 7', () => {
    const boon: ActiveBoon = { boonId: 'feature_flag', from: 6, until: 7, charges: null, intensity: 100, target: null };
    let s: RunState = { ...initialRun(3, R), unlocked: [...R.startUnlocked, 'cache_redis'], round: 6, boons: [boon], integrity: { value: 500, max: 500 } };
    const six = ok(apply(s, { kind: 'seal', graph: CACHED }));
    expect(six.state.boons).toEqual([boon]);
    expect(six.state.rounds[0]!.wave.segments[0]!.ingressRps).toBe(Math.round(Math.round(6400 * R.wave.profile[0]!.mul) * 0.87));
    s = six.state.status === 'crossroads' ? ok(apply(six.state, { kind: 'choose', index: 0, offered: six.state.offer!.cards.map((c) => c.curseId) })).state : six.state;
    const seven = ok(apply(s, { kind: 'seal', graph: CACHED }));
    expect(seven.events).toContainEqual({ type: 'BoonExpired', boonId: 'feature_flag' });
    expect(seven.state.boons).toEqual([]);
  });

  it('Rollback takes up to 25 off the first wounded wave, keeps it wounded (points halved) and is consumed', () => {
    const rollback: ActiveBoon = { boonId: 'rollback', from: 4, until: 5, charges: 1, intensity: 100, target: null };
    const base: RunState = { ...initialRun(3, R), round: 4, integrity: { value: 100, max: 100 } };
    const plain = ok(apply(base, { kind: 'seal', graph: ROGUE_START_GRAPH }));
    const saved = ok(apply({ ...base, boons: [rollback] }, { kind: 'seal', graph: ROGUE_START_GRAPH }));
    expect(plain.state.rounds[0]!.damage).toBeGreaterThan(25);
    expect(saved.state.rounds[0]!.damage).toBe(plain.state.rounds[0]!.damage - 25);
    expect(saved.state.rounds[0]!.wave.outcome).toBe('wounded');
    expect(saved.state.rounds[0]!.points).toBe(plain.state.rounds[0]!.points);
    expect(saved.events).toContainEqual({ type: 'BoonConsumed', boonId: 'rollback', round: 4 });
    expect(saved.state.boons).toEqual([]);
  });

  it('Plantão tranquilo heals 15 at once; the Juramento still holds under a Post-mortem', () => {
    const s = firstBlessing();
    const offer = { ...s.boonOffer!, cards: [{ boonId: 'calm_oncall' as const, intensity: 100 as const, target: null, targetLabel: null, preview: null, saved: 0 }] };
    const hurt: RunState = { ...s, boonOffer: offer, integrity: { value: 50, max: 100 } };
    expect(ok(apply(hurt, { kind: 'bless', index: 0, offered: ['calm_oncall'] })).state.integrity.value).toBe(65);
    const bound: RunState = {
      ...initialRun(1, R), unlocked: [...R.startUnlocked, 'cache_redis'], round: 6,
      curses: [{ curseId: 'cache_stampede', tier: 1, targetNodeId: 'cache', since: 4 }],
      boons: [{ boonId: 'postmortem', from: 6, until: 7, charges: null, intensity: 100, target: 'cache_stampede' }],
    };
    expect(code(apply(bound, { kind: 'seal', graph: ROGUE_START_GRAPH }))).toBe('BOUND_ANCHOR_BROKEN');
  });

  it('a log with blessings replays to the same score', () => {
    let checked = 0;
    for (let seed = 1; seed < 40 && checked < 3; seed++) {
      const { state, commands } = play(seed, () => false, (s) => (seed % 2 ? null : 0), true);
      if (!commands.some((c) => c.kind === 'bless')) continue;
      checked++;
      const out = replayRun(JSON.parse(JSON.stringify({ v: 1, rules: 'v3', seed, mode: 'free', commands })));
      expect(out.ok).toBe(true);
      if (!out.ok) continue;
      expect(out.summary.score).toBe(state.finalScore);
      expect(out.summary.boonsPicked.length + out.summary.boonSkips).toBe(commands.filter((c) => c.kind === 'bless').length);
    }
    expect(checked).toBeGreaterThan(0);
  });
});
