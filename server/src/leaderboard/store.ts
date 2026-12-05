import type { LeaderboardEntry, LeaderboardSeason } from '@sdq/shared';

export type MaybePromise<T> = T | Promise<T>;

export interface LeaderboardStore {
  /** `season` defaults to `legacy`, the pre-v2 board kept under the original key. */
  add(entry: LeaderboardEntry, season?: LeaderboardSeason): MaybePromise<void>;
  listByProblem(problemId: string, limit: number, season?: LeaderboardSeason): MaybePromise<LeaderboardEntry[]>;
  reset(): MaybePromise<void>;
}

export class InMemoryLeaderboardStore implements LeaderboardStore {
  private entries: { season: LeaderboardSeason; entry: LeaderboardEntry }[] = [];

  add(entry: LeaderboardEntry, season: LeaderboardSeason = 'legacy'): void {
    this.entries.push({ season, entry: { ...entry } });
  }

  listByProblem(problemId: string, limit: number, season: LeaderboardSeason = 'legacy'): LeaderboardEntry[] {
    return this.entries
      .filter((row) => row.season === season && row.entry.problemId === problemId)
      .map((row) => ({ ...row.entry }))
      .sort((a, b) => {
        if (a.elapsedMs !== b.elapsedMs) {
          return a.elapsedMs - b.elapsedMs;
        }
        return b.score - a.score;
      })
      .slice(0, limit);
  }

  reset(): void {
    this.entries = [];
  }
}
