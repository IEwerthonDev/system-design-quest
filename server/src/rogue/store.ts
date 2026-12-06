import type { RunResult } from '@sdq/shared';

export interface RogueEntry {
  nickname: string;
  userId: string;
  score: number;
  result: RunResult;
  rounds: number;
  wounded: number;
  seed: number;
  rules: string;
  createdAt: string;
}

/** Persistence of the Ultimato boards (AD-058); mockable in tests. */
export interface RogueStore {
  getBoard(key: string): Promise<RogueEntry[]>;
  putBoard(key: string, entries: RogueEntry[], ttlSeconds: number): Promise<void>;
  /** Marks the user's official daily attempt; true only for the first call of that day. */
  claimFirst(date: string, userId: string, ttlSeconds: number): Promise<boolean>;
  /** Increments a counter and returns the new value (sets the TTL on creation). */
  incr(key: string, ttlSeconds: number): Promise<number>;
}

export const DAILY_TTL_SECONDS = 30 * 24 * 3600;
export const SEED_TTL_SECONDS = 90 * 24 * 3600;
export const ROGUE_BOARD_LIMIT = 50;

export function dailyBoardKey(date: string): string {
  return `rogue:daily:${date}`;
}

export function seedBoardKey(seed: number, rules: string): string {
  return `rogue:seed:${seed}:${rules}`;
}

/** Score ↓, wounded rounds ↑, earliest submission ↑ (RG-09.5). */
export function compareEntries(a: RogueEntry, b: RogueEntry): number {
  if (a.score !== b.score) return b.score - a.score;
  if (a.wounded !== b.wounded) return a.wounded - b.wounded;
  return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;
}

/** Keeps each user's best entry, sorted, capped to the board size. */
export function mergeIntoBoard(board: RogueEntry[], entry: RogueEntry, limit = ROGUE_BOARD_LIMIT): RogueEntry[] {
  const current = board.find((e) => e.userId === entry.userId);
  const rest = board.filter((e) => e.userId !== entry.userId);
  const best = current && compareEntries(current, entry) <= 0 ? current : entry;
  return [...rest, best].sort(compareEntries).slice(0, limit);
}

export class InMemoryRogueStore implements RogueStore {
  readonly boards = new Map<string, RogueEntry[]>();
  readonly firsts = new Set<string>();
  readonly counters = new Map<string, number>();

  async getBoard(key: string): Promise<RogueEntry[]> {
    return (this.boards.get(key) ?? []).map((e) => ({ ...e }));
  }

  async putBoard(key: string, entries: RogueEntry[]): Promise<void> {
    this.boards.set(key, entries.map((e) => ({ ...e })));
  }

  async claimFirst(date: string, userId: string): Promise<boolean> {
    const key = `${date}:${userId}`;
    if (this.firsts.has(key)) return false;
    this.firsts.add(key);
    return true;
  }

  async incr(key: string): Promise<number> {
    const next = (this.counters.get(key) ?? 0) + 1;
    this.counters.set(key, next);
    return next;
  }
}
