import { applyRunCommand, dailySeed, initialRun, ROGUE_RULES_V2, ROGUE_START_GRAPH, type RunCommand, type RunLog, type RunState } from '@sdq/shared';

/** A finished run recorded the way the client records it: seals the starting drawing, cashes out at `cashOutAt`. */
export function recordLog(seed: number, opts: { cashOutAt?: number | null; daily?: string; bless?: number | null } = {}): { log: RunLog; state: RunState } {
  const mode = opts.daily ? 'daily' : 'free';
  const realSeed = opts.daily ? dailySeed(opts.daily) : seed;
  let state = initialRun(realSeed, ROGUE_RULES_V2, mode, opts.daily ?? null);
  const commands: RunCommand[] = [];
  while (state.status !== 'ended') {
    const cmd: RunCommand =
      state.status === 'blessing'
        ? { kind: 'bless', index: opts.bless === undefined ? null : opts.bless, offered: state.boonOffer!.cards.map((c) => c.boonId) }
        : state.status === 'crossroads'
          ? state.round === (opts.cashOutAt === undefined ? 2 : opts.cashOutAt)
            ? { kind: 'cashout' }
            : { kind: 'choose', index: 0, offered: state.offer!.cards.map((c) => c.curseId) }
          : { kind: 'seal', graph: ROGUE_START_GRAPH };
    const step = applyRunCommand(state, cmd);
    if (!step.ok) throw new Error(step.code);
    commands.push(cmd);
    state = step.state;
  }
  const log: RunLog = { v: 1, rules: 'v2', seed: realSeed, mode, ...(opts.daily ? { dailyDate: opts.daily } : {}), commands };
  return { log: JSON.parse(JSON.stringify(log)) as RunLog, state };
}
