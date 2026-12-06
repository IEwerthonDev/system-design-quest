import { applyRunCommand, dailySeed, initialRun, ROGUE_RULES_V3, ROGUE_START_GRAPH, type RunCommand, type RunLog, type RunState } from '@sdq/shared';

/** The starting drawing with App Servers for the round's load: the fix a player makes in the middle of the wave. */
function fixedStart(round: number) {
  return { ...ROGUE_START_GRAPH, nodes: ROGUE_START_GRAPH.nodes.map((n) => (n.id === 'app' ? { ...n, replicas: 3 + round } : n)) };
}

/** A finished run recorded the way the client records it: seals the starting drawing, cashes out at `cashOutAt`. */
export function recordLog(seed: number, opts: { cashOutAt?: number | null; daily?: string; bless?: number | null; fixAt?: number } = {}): { log: RunLog; state: RunState } {
  const mode = opts.daily ? 'daily' : 'free';
  const realSeed = opts.daily ? dailySeed(opts.daily) : seed;
  let state = initialRun(realSeed, ROGUE_RULES_V3, mode, opts.daily ?? null);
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
    if (state.status === 'wave') {
      const tail: RunCommand[] = opts.fixAt != null ? [{ kind: 'edit', at: opts.fixAt, graph: fixedStart(state.round) }, { kind: 'finish' }] : [{ kind: 'finish' }];
      for (const next of tail) {
        const live = applyRunCommand(state, next);
        if (!live.ok) throw new Error(live.code);
        commands.push(next);
        state = live.state;
      }
    }
  }
  const log: RunLog = { v: 1, rules: 'v3', seed: realSeed, mode, ...(opts.daily ? { dailyDate: opts.daily } : {}), commands };
  return { log: JSON.parse(JSON.stringify(log)) as RunLog, state };
}
