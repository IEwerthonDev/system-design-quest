import type { BoonId } from './boons';
import type { CurseId } from './curses';
import { dailySeed, isUtcDate, parseSeed } from './daily';
import type { RelicId } from './relics';
import { getRuleset, isRetiredRuleset, type RulesetId } from './rules';
import { applyRunCommand, initialRun, type RejectionCode, type RunCommand, type RunMode, type RunState } from './run';
import type { RunResult } from './score';

export interface RunLog {
  v: 1;
  rules: RulesetId;
  seed: number;
  mode: RunMode;
  dailyDate?: string;
  commands: RunCommand[];
  /** Only for divergence telemetry; never trusted. */
  clientScore?: number;
}

export type ReplayCode =
  | RejectionCode
  | 'BAD_LOG'
  | 'UNKNOWN_RULES'
  | 'RETIRED_RULES'
  | 'BAD_SEED'
  | 'BAD_DAILY_DATE'
  | 'DAILY_SEED_MISMATCH'
  | 'TOO_MANY_COMMANDS'
  | 'TOO_MANY_SEALS'
  | 'RUN_NOT_ENDED';

export interface RunSummary {
  score: number;
  result: RunResult;
  rounds: number;
  clean: number;
  wounded: number;
  curses: CurseId[];
  relics: RelicId[];
  /** Every curse chosen at a crossroads, in order (telemetry). */
  chosenCurses: CurseId[];
  boonsOffered: BoonId[];
  boonsPicked: BoonId[];
  boonSkips: number;
}

export type ReplayOutcome = { ok: true; state: RunState; summary: RunSummary } | { ok: false; code: ReplayCode; index?: number };

const COMMAND_KINDS = new Set(['seal', 'choose', 'reroll', 'cashout', 'useRelic', 'bless']);

/** Shape and limits of a submitted log, before any simulation runs. */
export function parseRunLog(input: unknown): { ok: true; log: RunLog } | { ok: false; code: ReplayCode } {
  if (!input || typeof input !== 'object') return { ok: false, code: 'BAD_LOG' };
  const raw = input as Record<string, unknown>;
  if (raw.v !== 1 || !Array.isArray(raw.commands) || (raw.mode !== 'daily' && raw.mode !== 'free')) return { ok: false, code: 'BAD_LOG' };
  const rules = typeof raw.rules === 'string' ? getRuleset(raw.rules) : null;
  if (!rules) return { ok: false, code: typeof raw.rules === 'string' && isRetiredRuleset(raw.rules) ? 'RETIRED_RULES' : 'UNKNOWN_RULES' };
  const seed = typeof raw.seed === 'number' ? parseSeed(raw.seed) : null;
  if (seed == null) return { ok: false, code: 'BAD_SEED' };
  const commands = raw.commands as unknown[];
  if (commands.length > rules.limits.maxCommands) return { ok: false, code: 'TOO_MANY_COMMANDS' };
  if (!commands.every((c) => c != null && typeof c === 'object' && COMMAND_KINDS.has(String((c as { kind?: unknown }).kind)))) return { ok: false, code: 'BAD_LOG' };
  if (commands.filter((c) => (c as { kind: string }).kind === 'seal').length > rules.limits.maxSeals) return { ok: false, code: 'TOO_MANY_SEALS' };
  let dailyDate: string | undefined;
  if (raw.mode === 'daily') {
    if (typeof raw.dailyDate !== 'string' || !isUtcDate(raw.dailyDate)) return { ok: false, code: 'BAD_DAILY_DATE' };
    if (dailySeed(raw.dailyDate) !== seed) return { ok: false, code: 'DAILY_SEED_MISMATCH' };
    dailyDate = raw.dailyDate;
  }
  return {
    ok: true,
    log: {
      v: 1,
      rules: rules.id,
      seed,
      mode: raw.mode,
      ...(dailyDate ? { dailyDate } : {}),
      commands: commands as RunCommand[],
      ...(typeof raw.clientScore === 'number' ? { clientScore: raw.clientScore } : {}),
    },
  };
}

export function summarize(state: RunState): RunSummary | null {
  if (state.status !== 'ended' || state.result == null || state.finalScore == null) return null;
  return {
    score: state.finalScore,
    result: state.result,
    rounds: state.rounds.length,
    clean: state.rounds.filter((r) => r.wave.outcome === 'clean').length,
    wounded: state.rounds.filter((r) => r.wave.outcome === 'wounded').length,
    curses: state.curses.map((c) => c.curseId),
    relics: state.relics.map((r) => r.relicId),
    chosenCurses: state.offerHistory.map((h) => h.chosen).filter((id): id is CurseId => id != null),
    boonsOffered: state.boonHistory.flatMap((h) => h.ids),
    boonsPicked: state.boonHistory.map((h) => h.chosen).filter((id): id is BoonId => id != null),
    boonSkips: state.boonHistory.filter((h) => h.chosen == null).length,
  };
}

/** Re-runs the log with the same reducer as the client; the score is whatever the reducer says (AD-058). */
export function replayRun(input: unknown): ReplayOutcome {
  const parsed = parseRunLog(input);
  if (!parsed.ok) return parsed;
  const log = parsed.log;
  let state = initialRun(log.seed, getRuleset(log.rules)!, log.mode, log.dailyDate ?? null);
  for (let i = 0; i < log.commands.length; i++) {
    const step = applyRunCommand(state, log.commands[i]!);
    if (!step.ok) return { ok: false, code: step.code, index: i };
    state = step.state;
  }
  const summary = summarize(state);
  if (!summary) return { ok: false, code: 'RUN_NOT_ENDED' };
  return { ok: true, state, summary };
}
