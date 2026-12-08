/**
 * Weight of the requirements contract (F1) in the final score when the quest has one. Planning is a bonus
 * (AD-114): the contract only raises the score, so a player who skips it to draw right away loses nothing
 * but the planning star.
 */
export const CONTRACT_WEIGHT = 0.25;

export interface CombineScoreInput {
  /** Structural rubric score before the cost-cap penalty (coverage, rules, detail bonus). */
  structural: number;
  /** Requirements contract score, 0–100; null when there is nothing to promise (free lab). */
  contract: number | null;
  /** min(rigorous, pragmatic) when the AI judge ran; null on the structural path. */
  llm: number | null;
  /** Soft cost-cap penalty (AD-051), applied last so nobody can score around it. */
  budgetPenalty?: number;
  /**
   * AD-114: in practice the contract is a bonus (only raises the score); in an interview gathering
   * requirements is part of the round, so it keeps its full 25 % weight. Default: bonus.
   */
  contractWeighting?: 'bonus' | 'weighted';
}

/**
 * One criterion for both judge paths (C5): design = structural, or the mean of structural and the AI when
 * it ran; then 75 % design + 25 % contract when that is higher than the design alone (AD-114: a bonus,
 * never a loss); then the cost penalty. AD-016 still turns it into a verdict.
 */
export function combineJudgeScore(input: CombineScoreInput): number {
  const clamp = (n: number): number => Math.max(0, Math.min(100, n));
  const structural = clamp(input.structural);
  const design = input.llm == null ? structural : (structural + clamp(input.llm)) / 2;
  const mixed = input.contract == null ? design : (1 - CONTRACT_WEIGHT) * design + CONTRACT_WEIGHT * clamp(input.contract);
  const withContract = input.contractWeighting === 'weighted' ? mixed : Math.max(design, mixed);
  return clamp(Math.round(withContract) - (input.budgetPenalty ?? 0));
}
