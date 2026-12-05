import { getProblem, isArchivedProblemId, type LeaderboardSeason } from '@sdq/shared';

export interface LeaderboardBoard {
  season: LeaderboardSeason;
  /** No new entries: the pre-v2 board of a kept mission or any board of an archived one. */
  frozen: boolean;
}

export type ResolveBoardResult =
  | ({ ok: true } & LeaderboardBoard)
  | { ok: false; code: 'UNKNOWN_PROBLEM' | 'INVALID_SEASON'; message: string };

export function isKnownLeaderboardProblem(problemId: string): boolean {
  return Boolean(getProblem(problemId)) || isArchivedProblemId(problemId);
}

/**
 * Which board a GET reads (MISSOES-V2 §6.2 item 9). v2 missions default to the v2 board and keep the
 * old one readable as `legacy` ("antes da v2"); archived missions only have their frozen legacy board.
 */
export function resolveLeaderboardBoard(problemId: string, requested?: string): ResolveBoardResult {
  if (!isKnownLeaderboardProblem(problemId)) {
    return { ok: false, code: 'UNKNOWN_PROBLEM', message: `Unknown problemId: ${problemId}` };
  }
  if (requested !== undefined && requested !== 'v2' && requested !== 'legacy') {
    return { ok: false, code: 'INVALID_SEASON', message: 'season must be "v2" or "legacy"' };
  }
  if (isArchivedProblemId(problemId)) return { ok: true, season: 'legacy', frozen: true };
  const season = requested ?? 'v2';
  return { ok: true, season, frozen: season === 'legacy' };
}
