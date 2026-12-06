import { describe, expect, it } from 'vitest';
import { dailySeed } from './daily';
import { replayRun, type RunLog } from './replay';
import { ROGUE_RULES_V3 as R } from './rules';
import { applyRunCommand, initialRun, playWave, ROGUE_START_GRAPH, type RunCommand, type RunState } from './run';

/** A client-side run: seals the starting drawing and takes the first card, recording the log. */
function recordRun(seed: number, cashOutAt: number | null = null): { log: RunLog; state: RunState } {
  let state = initialRun(seed, R);
  const commands: RunCommand[] = [];
  while (state.status !== 'ended') {
    const cmd: RunCommand =
      state.status === 'blessing'
        ? { kind: 'bless', index: state.round % 2 ? 0 : null, offered: state.boonOffer!.cards.map((c) => c.boonId) }
        : state.status === 'crossroads'
        ? state.round === cashOutAt
          ? { kind: 'cashout' }
          : { kind: 'choose', index: 0, offered: state.offer!.cards.map((c) => c.curseId) }
        : { kind: 'seal', graph: ROGUE_START_GRAPH };
    const step = cmd.kind === 'seal' ? playWave(state, cmd.graph) : applyRunCommand(state, cmd);
    if (!step.ok) throw new Error(step.code);
    commands.push(JSON.parse(JSON.stringify(cmd)) as RunCommand);
    if (cmd.kind === 'seal') commands.push({ kind: 'finish' });
    state = step.state;
  }
  return { log: { v: 1, rules: 'v3', seed, mode: 'free', commands }, state };
}

describe('replayRun', () => {
  it('a recorded log reaches the same score as the client reducer', () => {
    for (const [seed, cash] of [[11, null], [12, 2], [13, 4]] as const) {
      const { log, state } = recordRun(seed, cash);
      const out = replayRun(JSON.parse(JSON.stringify({ ...log, clientScore: 999999 })));
      expect(out.ok).toBe(true);
      if (!out.ok) return;
      expect(out.summary.score).toBe(state.finalScore);
      expect(out.summary.result).toBe(state.result);
      expect(out.summary.rounds).toBe(state.rounds.length);
    }
  });

  it('rejects logs over the limits before simulating', () => {
    const seal: RunCommand = { kind: 'seal', graph: ROGUE_START_GRAPH };
    expect(replayRun({ v: 1, rules: 'v3', seed: 1, mode: 'free', commands: Array(11).fill(seal) })).toMatchObject({ ok: false, code: 'TOO_MANY_SEALS' });
    expect(replayRun({ v: 1, rules: 'v3', seed: 1, mode: 'free', commands: Array(R.limits.maxCommands + 1).fill({ kind: 'cashout' }) })).toMatchObject({ ok: false, code: 'TOO_MANY_COMMANDS' });
    const huge = { nodes: Array.from({ length: 201 }, (_, i) => ({ id: `n${i}`, type: 'app_server', label: '', position: { x: 0, y: 0 } })), edges: [] };
    expect(replayRun({ v: 1, rules: 'v3', seed: 1, mode: 'free', commands: [{ kind: 'seal', graph: huge }] })).toMatchObject({ ok: false, code: 'GRAPH_TOO_LARGE', index: 0 });
  });

  it('rejects bad shapes, unknown rulesets, bad seeds and a daily seed that is not the day’s', () => {
    expect(replayRun(null)).toMatchObject({ code: 'BAD_LOG' });
    expect(replayRun({ v: 1, rules: 'v1', seed: 1, mode: 'free', commands: [] })).toMatchObject({ code: 'UNKNOWN_RULES' });
    expect(replayRun({ v: 1, rules: 'v3', seed: -1, mode: 'free', commands: [] })).toMatchObject({ code: 'BAD_SEED' });
    expect(replayRun({ v: 1, rules: 'v3', seed: 1, mode: 'free', commands: [{ kind: 'hack' }] })).toMatchObject({ code: 'BAD_LOG' });
    expect(replayRun({ v: 1, rules: 'v3', seed: 1, mode: 'daily', dailyDate: '2026-12-05', commands: [] })).toMatchObject({ code: 'DAILY_SEED_MISMATCH' });
    expect(replayRun({ v: 1, rules: 'v3', seed: dailySeed('2026-12-05'), mode: 'daily', dailyDate: '2026-12-05', commands: [] })).toMatchObject({ code: 'RUN_NOT_ENDED' });
  });

  it('an incomplete log is RUN_NOT_ENDED and a tampered choice is OFFER_MISMATCH at its index', () => {
    const { log } = recordRun(21);
    expect(replayRun({ ...log, commands: log.commands.slice(0, 3) })).toMatchObject({ ok: false, code: 'RUN_NOT_ENDED' });
    const i = log.commands.findIndex((c) => c.kind === 'choose');
    const tampered = log.commands.map((c, j) => (j === i && c.kind === 'choose' ? { ...c, offered: [c.offered[2]!, c.offered[1]!, c.offered[0]!] } : c));
    expect(replayRun({ ...log, commands: tampered })).toMatchObject({ ok: false, code: 'OFFER_MISMATCH', index: i });
  });
});
