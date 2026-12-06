import { applyRunCommand, dailySeed, initialRun, ROGUE_RULES_V3, ROGUE_START_GRAPH, type ArchitectureGraph, type RunCommand, type RunLog, type RunState } from '@sdq/shared';
import type { RogueController, RogueResult } from './rogue-controller';

/** Plays a whole wave at once through the controller: seal, then the last second (tests only). */
export function playWaveNow(c: RogueController, graph: ArchitectureGraph): RogueResult {
  const started = c.startWave(graph);
  return started.ok ? c.finishWave() : started;
}

/** A finished run recorded as the client records it: seals the starting drawing, cashes out at `cashOutAt` (tests and dev prints only). */
export function recordTestRun(seed: number, opts: { cashOutAt?: number | null; daily?: string } = {}): { log: RunLog; state: RunState } {
  const mode = opts.daily ? 'daily' : 'free';
  const realSeed = opts.daily ? dailySeed(opts.daily) : seed;
  let state = initialRun(realSeed, ROGUE_RULES_V3, mode, opts.daily ?? null);
  const commands: RunCommand[] = [];
  const cashOutAt = opts.cashOutAt === undefined ? 2 : opts.cashOutAt;
  while (state.status !== 'ended') {
    const cmd: RunCommand =
      state.status === 'blessing'
        ? { kind: 'bless', index: null, offered: state.boonOffer!.cards.map((c) => c.boonId) }
        : state.status === 'crossroads'
          ? state.round === cashOutAt
            ? { kind: 'cashout' }
            : { kind: 'choose', index: 0, offered: state.offer!.cards.map((c) => c.curseId) }
          : { kind: 'seal', graph: ROGUE_START_GRAPH };
    const step = applyRunCommand(state, cmd);
    if (!step.ok) throw new Error(step.code);
    commands.push(cmd);
    state = step.state;
    if (state.status === 'wave') {
      const done = applyRunCommand(state, { kind: 'finish' });
      if (!done.ok) throw new Error(done.code);
      commands.push({ kind: 'finish' });
      state = done.state;
    }
  }
  const log: RunLog = { v: 1, rules: 'v3', seed: realSeed, mode, ...(opts.daily ? { dailyDate: opts.daily } : {}), commands };
  return { log: JSON.parse(JSON.stringify(log)) as RunLog, state };
}
