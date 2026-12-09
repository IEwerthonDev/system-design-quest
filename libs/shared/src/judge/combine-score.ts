/**
 * Weight of the requirements contract (F1) in the final score when the quest has one. Planning is a bonus
 * (AD-114): the contract only raises the score, so a player who skips it to draw right away loses nothing
 * but the planning star.
 */
export const CONTRACT_WEIGHT = 0.25;

/** The AI may move the structural score only this much (AD-132): it explains, the engine decides. */
export const AI_ADJUST_RANGE = { min: -15, max: 5 } as const;

export interface CombineScoreInput {
  /** Structural rubric score before the cost-cap penalty (coverage, rules, detail bonus). */
  structural: number;
  /** Requirements contract score, 0–100; null when there is nothing to promise (free lab). */
  contract: number | null;
  /** The AI judge's score when it ran (one call, AD-132); null on the structural path. */
  llm: number | null;
  /** Soft cost-cap penalty (AD-051), applied last so nobody can score around it. */
  budgetPenalty?: number;
  /**
   * AD-114: in practice the contract is a bonus (only raises the score); in an interview gathering
   * requirements is part of the round, so it keeps its full 25 % weight. Default: bonus.
   */
  contractWeighting?: 'bonus' | 'weighted';
  /** Highest design score the mission goals allow (AD-129); the AI's nudge never goes past it. Default 100. */
  ceiling?: number;
}

/**
 * One criterion for both judge paths (C5): design = structural, or structural + clamp(AI − structural, −15, +5)
 * when the AI ran (AD-132: the AI nudges, never decides); then 75 % design + 25 % contract when that is higher than the design alone (AD-114: a bonus,
 * never a loss); then the cost penalty. AD-016 still turns it into a verdict.
 */
export function combineJudgeScore(input: CombineScoreInput): number {
  const clamp = (n: number): number => Math.max(0, Math.min(100, n));
  const structural = clamp(input.structural);
  const adjust = input.llm == null ? 0 : Math.max(AI_ADJUST_RANGE.min, Math.min(AI_ADJUST_RANGE.max, clamp(input.llm) - structural));
  const design = Math.min(clamp(structural + adjust), Math.max(structural, input.ceiling ?? 100));
  const mixed = input.contract == null ? design : (1 - CONTRACT_WEIGHT) * design + CONTRACT_WEIGHT * clamp(input.contract);
  const withContract = input.contractWeighting === 'weighted' ? mixed : Math.max(design, mixed);
  return clamp(Math.round(withContract) - (input.budgetPenalty ?? 0));
}
