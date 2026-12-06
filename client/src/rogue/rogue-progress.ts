import { hash32, replayRun, summarize, type ProgressEvent, type RunLog, type RunState, type RunSummary } from '@sdq/shared';

/** `daily:AAAA-MM-DD` for the Ultimato do dia, `seed:<seed>:<rules>` otherwise (design §10). */
export function rogueRunKey(state: Pick<RunState, 'mode' | 'dailyDate' | 'seed' | 'rules'>): string {
  return state.mode === 'daily' && state.dailyDate ? `daily:${state.dailyDate}` : `seed:${state.seed}:${state.rules}`;
}

/**
 * Provisional result worked out in the browser: the log replayed with the same reducer the server
 * uses (AD-058); the final state is the fallback when the log does not replay.
 */
export function provisionalSummary(state: RunState, log: RunLog): RunSummary | null {
  const replay = replayRun(log);
  if (replay.ok) return replay.summary;
  return summarize(state);
}

export function rogueProgressEvent(state: RunState, summary: RunSummary, at: string): ProgressEvent {
  return {
    kind: 'rogue',
    runKey: rogueRunKey(state),
    result: summary.result,
    cleanRounds: summary.clean,
    woundedRounds: summary.wounded,
    activeCurses: summary.curses.length,
    boonOffers: summary.boonsPicked.length + summary.boonSkips,
    boonsPicked: summary.boonsPicked.length,
    at,
  };
}

const recorded = new Set<number>();

/** True the first time a given log is seen in this page: the end screen emits the event once per run (RG-10.1). */
export function claimRogueProgress(log: RunLog): boolean {
  const id = hash32(JSON.stringify(log));
  if (recorded.has(id)) return false;
  recorded.add(id);
  return true;
}

export function resetRogueProgressClaimsForTests(): void {
  recorded.clear();
}
