import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import { replayRun } from './replay';
import { ROGUE_RULES_V3 as R } from './rules';
import { applyRunCommand, initialRun, playWave, ROGUE_START_GRAPH, type RunCommand, type RunState, type RunStep } from './run';
import { runWave, runWaveTimeline, waveMomentAt, waveSoFar, type WaveState } from './wave';

const withApps = (n: number): ArchitectureGraph => ({ ...ROGUE_START_GRAPH, nodes: ROGUE_START_GRAPH.nodes.map((x) => (x.id === 'app' ? { ...x, replicas: n } : x)) });
const FIXED: ArchitectureGraph = {
  ...withApps(12),
  nodes: withApps(12).nodes.map((x) => (x.id === 'sql' && x.config?.kind === 'sql_db' ? { ...x, config: { ...x.config, replicationFactor: 3, shardCount: 2 } } : x)),
};
const state = (round: number): WaveState => ({ seed: 77, round, curses: [], relics: [], bonusCapUsd: 0 });
const at4 = (): RunState => ({ ...initialRun(77, R), round: 4, integrity: { value: 100, max: 100 } });

function ok(step: RunStep): Extract<RunStep, { ok: true }> {
  if (!step.ok) throw new Error(`rejected: ${step.code} ${step.detail ?? ''}`);
  return step;
}
const code = (step: RunStep): string | null => (step.ok ? null : step.code);

describe('live wave: each stretch runs on the drawing in effect (onda ao vivo)', () => {
  it('a fix in the middle stops the damage from growing: the stretches after it use the new drawing', () => {
    const broken = runWave(ROGUE_START_GRAPH, state(4), R);
    const fixed = runWaveTimeline([{ at: 0, graph: ROGUE_START_GRAPH }, { at: 30, graph: FIXED }], state(4), R);
    expect(broken.outcome).toBe('wounded');
    for (const s of fixed.segments) expect(s.rev).toBe(s.t0 < 30 ? 0 : 1);
    expect(fixed.segments.filter((s) => s.t0 >= 30).every((s) => s.p99 <= fixed.slo.p99Ms)).toBe(true);
    expect(fixed.p99BreachS).toBeLessThan(broken.p99BreachS);
    expect(fixed.damage.total).toBeLessThan(broken.damage.total);
    const earlier = runWaveTimeline([{ at: 0, graph: ROGUE_START_GRAPH }, { at: 12, graph: FIXED }], state(4), R);
    expect(earlier.damage.total).toBeLessThanOrEqual(fixed.damage.total);
  });

  it('cost is billed for the seconds each drawing stood', () => {
    const cheap = runWave(ROGUE_START_GRAPH, state(4), R).costUsd;
    const dear = runWave(FIXED, state(4), R).costUsd;
    const half = runWaveTimeline([{ at: 0, graph: ROGUE_START_GRAPH }, { at: 30, graph: FIXED }], state(4), R).costUsd;
    expect(Math.abs(half - (cheap + dear) / 2)).toBeLessThanOrEqual(1);
  });

  it('the load follows the profile and the peaks are marked', () => {
    const w = runWave(FIXED, state(2), R);
    for (const step of R.wave.profile) {
      const seg = w.segments.find((s) => s.t0 === step.from)!;
      expect(seg.load).toBe(step.mul);
      expect(seg.ingressRps).toBe(Math.round(w.rps * step.mul));
    }
    expect(R.wave.profile.filter((s) => s.peak).length).toBeGreaterThan(0);
  });

  it('damage so far only grows and, at the last second, is the wave damage without the cost part', () => {
    const w = runWaveTimeline([{ at: 0, graph: ROGUE_START_GRAPH }, { at: 30, graph: FIXED }], state(4), R);
    let prev = 0;
    for (let t = 0; t <= 60; t += 5) {
      const now = waveSoFar(w, t, R);
      expect(now.damage).toBeGreaterThanOrEqual(prev);
      prev = now.damage;
    }
    expect(waveSoFar(w, 30, R).damage).toBe(waveSoFar(w, 60, R).damage);
    expect(waveSoFar(w, 60, R).damage).toBe(w.damage.total - w.damage.cost);
  });

  it('the live board at second t is the stretch the wave records for t', () => {
    const timeline = [{ at: 0, graph: ROGUE_START_GRAPH }, { at: 30, graph: FIXED }];
    const w = runWaveTimeline(timeline, state(4), R);
    for (const t of [5, 25, 35, 45]) {
      const seg = w.segments.find((s) => s.t0 <= t && t < s.t1)!;
      const m = waveMomentAt(timeline, state(4), R, t);
      expect(m.evaluation.availability).toBe(seg.availability);
      expect(m.hottestId).toBe(seg.hottestId);
    }
  });
});

describe('live wave in the reducer', () => {
  it('seal starts the wave, nothing is decided until finish', () => {
    const started = ok(applyRunCommand(at4(), { kind: 'seal', graph: ROGUE_START_GRAPH }));
    expect(started.state.status).toBe('wave');
    expect(started.state.rounds).toHaveLength(0);
    expect(code(applyRunCommand(started.state, { kind: 'seal', graph: ROGUE_START_GRAPH }))).toBe('NOT_BUILDING');
    const done = ok(applyRunCommand(started.state, { kind: 'finish' }));
    expect(done.state.live).toBeNull();
    expect(done.state.rounds).toHaveLength(1);
  });

  it('a fix during the wave lowers the damage and the drawing kept is the last one', () => {
    const plain = ok(playWave(at4(), ROGUE_START_GRAPH));
    const fixed = ok(playWave(at4(), ROGUE_START_GRAPH, [{ at: 20, graph: FIXED }]));
    expect(fixed.state.integrity.value).toBeGreaterThan(plain.state.integrity.value);
    expect(fixed.state.lastGraph!.nodes.find((n) => n.id === 'app')!.replicas).toBe(12);
    expect(fixed.events.map((e) => e.type).slice(0, 2)).toEqual(['WaveStarted', 'WaveEdited']);
  });

  it('rejects edits outside the wave, out of order, past the last second and over the limit; same second replaces', () => {
    expect(code(applyRunCommand(at4(), { kind: 'edit', at: 3, graph: FIXED }))).toBe('NOT_IN_WAVE');
    expect(code(applyRunCommand(at4(), { kind: 'finish' }))).toBe('NOT_IN_WAVE');
    let s = ok(applyRunCommand(at4(), { kind: 'seal', graph: ROGUE_START_GRAPH })).state;
    s = ok(applyRunCommand(s, { kind: 'edit', at: 10, graph: FIXED })).state;
    expect(code(applyRunCommand(s, { kind: 'edit', at: 9, graph: FIXED }))).toBe('EDIT_OUT_OF_ORDER');
    expect(code(applyRunCommand(s, { kind: 'edit', at: R.wave.seconds, graph: FIXED }))).toBe('EDIT_OUT_OF_WAVE');
    expect(code(applyRunCommand(s, { kind: 'edit', at: 10.5, graph: FIXED }))).toBe('EDIT_OUT_OF_WAVE');
    expect(code(applyRunCommand(s, { kind: 'edit', at: -1, graph: FIXED }))).toBe('EDIT_OUT_OF_WAVE');
    const same = ok(applyRunCommand(s, { kind: 'edit', at: 10, graph: withApps(6) })).state;
    expect(same.live!.timeline).toHaveLength(2);
    expect(same.live!.timeline[1]!.graph.nodes.find((n) => n.id === 'app')!.replicas).toBe(6);
    let full = ok(applyRunCommand(at4(), { kind: 'seal', graph: ROGUE_START_GRAPH })).state;
    for (let i = 1; i <= R.live.maxEditsPerWave; i++) full = ok(applyRunCommand(full, { kind: 'edit', at: i, graph: withApps(3 + (i % 3)) })).state;
    expect(code(applyRunCommand(full, { kind: 'edit', at: 59, graph: FIXED }))).toBe('TOO_MANY_EDITS');
  });

  it('an edit follows the same rules as the seal (locked runes)', () => {
    const s = ok(applyRunCommand(at4(), { kind: 'seal', graph: ROGUE_START_GRAPH })).state;
    const locked: ArchitectureGraph = { ...ROGUE_START_GRAPH, nodes: [...ROGUE_START_GRAPH.nodes, { id: 'c', type: 'cache_redis', label: 'c', position: { x: 0, y: 0 } }] };
    expect(code(applyRunCommand(s, { kind: 'edit', at: 5, graph: locked }))).toBe('LOCKED_COMPONENT');
  });
});

describe('replay of a live run (AD-058 with AD-110)', () => {
  function record(seed: number): { commands: RunCommand[]; state: RunState } {
    let s = initialRun(seed, R);
    const commands: RunCommand[] = [];
    const push = (cmd: RunCommand): void => {
      const step = applyRunCommand(s, cmd);
      if (!step.ok) throw new Error(step.code);
      commands.push(JSON.parse(JSON.stringify(cmd)) as RunCommand);
      s = step.state;
    };
    while (s.status !== 'ended') {
      if (s.status === 'building') {
        push({ kind: 'seal', graph: withApps(3) });
        push({ kind: 'edit', at: 14, graph: withApps(5 + Math.min(4, s.round)) });
        push({ kind: 'edit', at: 40, graph: withApps(4 + Math.min(4, s.round)) });
        push({ kind: 'finish' });
      } else if (s.status === 'crossroads') push(s.round >= 4 ? { kind: 'cashout' } : { kind: 'choose', index: 0, offered: s.offer!.cards.map((c) => c.curseId) });
      else if (s.status === 'blessing') push({ kind: 'bless', index: null, offered: s.boonOffer!.cards.map((c) => c.boonId) });
    }
    return { commands, state: s };
  }

  it('the server reaches the same score from the log with the instants of every fix', () => {
    const { commands, state } = record(5);
    const out = replayRun({ v: 1, rules: 'v3', seed: 5, mode: 'free', commands });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.summary.score).toBe(state.finalScore);
  });

  it('a log whose fix goes back in time is rejected at that command', () => {
    const { commands } = record(5);
    const i = commands.findIndex((c) => c.kind === 'edit' && c.at === 40);
    const tampered = commands.map((c, j) => (j === i ? { ...c, at: 3 } : c));
    expect(replayRun({ v: 1, rules: 'v3', seed: 5, mode: 'free', commands: tampered })).toMatchObject({ ok: false, code: 'EDIT_OUT_OF_ORDER', index: i });
    const outside = commands.map((c, j) => (j === i ? { ...c, at: 600 } : c));
    expect(replayRun({ v: 1, rules: 'v3', seed: 5, mode: 'free', commands: outside })).toMatchObject({ ok: false, code: 'EDIT_OUT_OF_WAVE', index: i });
  });
});
