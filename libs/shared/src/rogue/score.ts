import type { Ruleset } from './rules';

/** Budget damage thresholds in tenths of a percent of the error budget: round(15 × log2(burn)) without Math.log in the hot path. */
const BUDGET_DAMAGE_TENTHS = [
  1024, 1072, 1123, 1176, 1232, 1290, 1351, 1415, 1482, 1552, 1625, 1702, 1782, 1867, 1955, 2047, 2144, 2245, 2352, 2463, 2579, 2701, 2829, 2963,
  3103, 3250, 3403, 3564, 3733, 3909, 4094, 4288, 4490, 4703, 4925, 5158, 5402, 5657, 5925, 6205, 6499, 6806, 7128, 7465, 7818, 8187, 8575,
  8980, 9405, 9850, 10315, 10803, 11314, 11849, 12410, 12997, 13611, 14255, 14929, 15635,
] as const;

export interface DamageBreakdown {
  budget: number;
  p99: number;
  cost: number;
  /** Stale reads above the consistency SLO; absent when there are none. */
  stale?: number;
  total: number;
}

/** min(60, round(15 × log2(burn))) where burn = budgetUsedPct / 100 (BALANCEAMENTO §6). */
export function budgetDamage(budgetUsedPct: number, rules: Ruleset): number {
  const tenths = Math.round(budgetUsedPct * 10);
  let d = 0;
  while (d < BUDGET_DAMAGE_TENTHS.length && tenths >= BUDGET_DAMAGE_TENTHS[d]!) d++;
  return Math.min(rules.damage.budgetMax, d);
}

/** The first seconds above the p99 target are tolerated; then 5 per started window of 6 s, up to 30. */
export function p99Damage(breachS: number, rules: Ruleset): number {
  const over = breachS - rules.wave.p99GraceS;
  if (over <= 0) return 0;
  return Math.min(rules.damage.p99Max, rules.damage.p99Step * Math.ceil(over / rules.damage.p99WindowS));
}

/** 5 per started 10 % above the ceiling. */
export function costDamage(costUsd: number, capUsd: number, rules: Ruleset): number {
  const over = costUsd - capUsd;
  if (over <= 0 || capUsd <= 0) return 0;
  return rules.damage.costStep * Math.ceil((over * 10) / capUsd);
}

/** 1 per whole percent of stale reads once they pass the consistency SLO, up to the cap. */
export function staleDamage(staleReadPct: number, rules: Ruleset): number {
  if (staleReadPct <= rules.consistency.staleReadSloPct) return 0;
  return Math.min(rules.damage.staleMax, Math.max(1, Math.floor(staleReadPct)));
}

export function waveDamage(budgetUsedPct: number, p99BreachS: number, costUsd: number, capUsd: number, rules: Ruleset, staleReadPct = 0): DamageBreakdown {
  const budget = budgetDamage(budgetUsedPct, rules);
  const p99 = p99Damage(p99BreachS, rules);
  const cost = costDamage(costUsd, capUsd, rules);
  const stale = staleDamage(staleReadPct, rules);
  return { budget, p99, cost, ...(stale > 0 ? { stale } : {}), total: budget + p99 + cost + stale };
}

export function isEfficient(costUsd: number, capUsd: number, rules: Ruleset): boolean {
  return costUsd * 100 <= capUsd * rules.score.efficientAtPct;
}

/** P(r) = floor(100 × r × M × Q × E), M = 1 + 0.15 × Σ(danger × tier), in integer arithmetic. */
export function roundPoints(round: number, dangerSum: number, outcome: 'clean' | 'wounded', efficient: boolean, rules: Ruleset): number {
  const m100 = 100 + rules.score.dangerBonusPct * dangerSum;
  const q2 = outcome === 'clean' ? 2 : 1;
  const e10 = efficient ? 11 : 10;
  return Math.floor((rules.score.perRound * round * m100 * q2 * e10) / (100 * 2 * 10));
}

export type RunResult = 'victory' | 'cashout' | 'broken';

export function finalScore(spoils: number, result: RunResult, rules: Ruleset): number {
  if (result === 'victory') return Math.floor((spoils * rules.score.victoryNum) / rules.score.victoryDen);
  if (result === 'broken') return Math.floor((spoils * rules.score.brokenNum) / rules.score.brokenDen);
  return spoils;
}
