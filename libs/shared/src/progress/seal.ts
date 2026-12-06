import type { Verdict } from '../schema/judge';

/** Score floor of a seal: the PASS bar of AD-016. */
export const SEAL_MIN_SCORE = 80;

/** Objective and goals (metas) of a mission checked on the submitted drawing. */
export interface GoalTally {
  objective: boolean;
  /** Goals met out of `total`. */
  met: number;
  total: number;
}

export interface SealCheck {
  verdict: Verdict;
  score: number;
  /** Null or absent when the quest has no goals (Archive, sandbox): only the verdict counts. */
  goals?: GoalTally | null;
}

export function goalsComplete(goals: GoalTally | null | undefined): boolean {
  return goals == null || (goals.objective && goals.met >= goals.total);
}

/** Share of the objective plus goals met (0..1); 1 when the quest has no goals. */
export function goalShare(goals: GoalTally | null | undefined): number {
  if (goals == null) return 1;
  const total = goals.total + 1;
  const met = Math.min(goals.met, goals.total) + (goals.objective ? 1 : 0);
  return Math.max(0, Math.min(1, met / total));
}

/** The one seal rule (AD-067): PASS with score ≥ 80 and the objective plus every goal met on the same submission. */
export function isSealed(r: SealCheck): boolean {
  return r.verdict === 'PASS' && r.score >= SEAL_MIN_SCORE && goalsComplete(r.goals);
}

export interface SealGap {
  sealed: boolean;
  /** Everything but the verdict is there, or everything but the goals: the result says "quase selado". */
  almost: boolean;
  /** Points missing to reach the PASS bar (0 when the verdict is already PASS). */
  scoreShort: number;
  /** The council has not given PASS yet (score under 80 or a critical blocker). */
  needsPass: boolean;
  objectiveOpen: boolean;
  goalsOpen: number;
}

/** What a submission still lacks for the seal. "Almost" = PASS missing only goals, or goals done with a PARTIAL. */
export function sealGap(r: SealCheck): SealGap {
  const sealed = isSealed(r);
  const needsPass = !(r.verdict === 'PASS' && r.score >= SEAL_MIN_SCORE);
  const objectiveOpen = r.goals != null && !r.goals.objective;
  const goalsOpen = r.goals ? Math.max(0, r.goals.total - r.goals.met) : 0;
  const goalsDone = !objectiveOpen && goalsOpen === 0;
  const almost = !sealed && ((r.verdict === 'PASS' && !goalsDone) || (r.verdict === 'PARTIAL' && goalsDone && r.goals != null));
  return { sealed, almost, scoreShort: needsPass ? Math.max(0, SEAL_MIN_SCORE - r.score) : 0, needsPass, objectiveOpen, goalsOpen };
}

/**
 * Seal of a saved quest record. `sealed` is written by every judged attempt since AD-067; a record
 * without it was saved before the rule and keeps the seal its PASS gave it (grandfathered).
 */
export function isQuestSealed(q: { bestVerdict: Verdict; sealed?: boolean } | null | undefined): boolean {
  if (!q) return false;
  return q.sealed ?? q.bestVerdict === 'PASS';
}
