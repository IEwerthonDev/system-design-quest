import { isUtcDate, replayRun, utcDay, type ReplayCode, type RunResult, type RunSummary } from '@sdq/shared';
import {
  DAILY_TTL_SECONDS,
  ROGUE_BOARD_LIMIT,
  SEED_TTL_SECONDS,
  compareEntries,
  dailyBoardKey,
  mergeIntoBoard,
  seedBoardKey,
  type RogueEntry,
  type RogueStore,
} from './store';

export const ROGUE_SUBMITS_PER_HOUR = 10;
const STATS_TTL_SECONDS = 40 * 24 * 3600;
const DAILY_GRACE_MS = 60 * 60 * 1000;

export type RogueSubmitCode = ReplayCode | 'DAILY_EXPIRED';

export type RogueSubmitOutcome =
  | { ok: true; score: number; result: RunResult; official: boolean; rank: number | null; summary: RunSummary }
  | { ok: false; status: 422; code: RogueSubmitCode; index?: number }
  | { ok: false; status: 429; code: 'RATE_LIMITED' };

export interface RogueService {
  submit(input: { userId: string; nickname: string; log: unknown }): Promise<RogueSubmitOutcome>;
  daily(date: string): Promise<RogueEntry[]>;
  bySeed(seed: number, rules: string): Promise<RogueEntry[]>;
}

/** A daily run still counts on its own UTC day, or within one hour after the next midnight. */
export function dailyStillOpen(date: string, nowMs: number): boolean {
  if (!isUtcDate(date)) return false;
  const start = Date.parse(`${date}T00:00:00Z`);
  return nowMs >= start && nowMs < start + 24 * 3600 * 1000 + DAILY_GRACE_MS;
}

/**
 * Verifies a run by replaying its log with the shared reducer; the client's score is never read
 * (AD-058). Daily: only the first finished run of each user enters the official board.
 */
export function createRogueService(store: RogueStore, now: () => number = Date.now): RogueService {
  const stat = (date: string, suffix: string) => store.incr(`stats:rogue:${date}:${suffix}`, STATS_TTL_SECONDS);

  return {
    async submit({ userId, nickname, log }) {
      const nowMs = now();
      const today = utcDay(new Date(nowMs));
      const hour = Math.floor(nowMs / 3_600_000);
      if ((await store.incr(`rogue:rate:${userId}:${hour}`, 3600)) > ROGUE_SUBMITS_PER_HOUR) return { ok: false, status: 429, code: 'RATE_LIMITED' };

      const replay = replayRun(log);
      if (!replay.ok) {
        await stat(today, `reject:${replay.code}`);
        return { ok: false, status: 422, code: replay.code, ...(replay.index != null ? { index: replay.index } : {}) };
      }
      const { state, summary } = replay;
      if (state.mode === 'daily' && !dailyStillOpen(state.dailyDate ?? '', nowMs)) {
        await stat(today, 'reject:DAILY_EXPIRED');
        return { ok: false, status: 422, code: 'DAILY_EXPIRED' };
      }

      const entry: RogueEntry = {
        nickname,
        userId,
        score: summary.score,
        result: summary.result,
        rounds: summary.rounds,
        wounded: summary.wounded,
        seed: state.seed,
        rules: state.rules,
        createdAt: new Date(nowMs).toISOString(),
      };
      let official = true;
      let boardKey = seedBoardKey(state.seed, state.rules);
      let ttl = SEED_TTL_SECONDS;
      if (state.mode === 'daily') {
        official = await store.claimFirst(state.dailyDate!, userId, DAILY_TTL_SECONDS);
        boardKey = dailyBoardKey(state.dailyDate!);
        ttl = DAILY_TTL_SECONDS;
      }
      let rank: number | null = null;
      if (official) {
        const board = mergeIntoBoard(await store.getBoard(boardKey), entry);
        await store.putBoard(boardKey, board, ttl);
        const at = board.findIndex((e) => e.userId === userId && compareEntries(e, entry) === 0);
        rank = at >= 0 ? at + 1 : null;
      }

      await stat(today, `result:${summary.result}`);
      for (const id of summary.chosenCurses) await stat(today, `choice:${id}`);
      for (const id of summary.boonsOffered) await stat(today, `boon_offered:${id}`);
      for (const id of summary.boonsPicked) await stat(today, `boon:${id}`);
      for (let i = 0; i < summary.boonSkips; i++) await stat(today, 'boon:skip');

      return { ok: true, score: summary.score, result: summary.result, official, rank, summary };
    },

    async daily(date) {
      return (await store.getBoard(dailyBoardKey(date))).sort(compareEntries).slice(0, ROGUE_BOARD_LIMIT);
    },

    async bySeed(seed, rules) {
      return (await store.getBoard(seedBoardKey(seed, rules))).sort(compareEntries).slice(0, ROGUE_BOARD_LIMIT);
    },
  };
}
