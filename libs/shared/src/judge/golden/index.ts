export { GOLDEN_CASES, type GoldenCase, type GoldenExpectation } from './cases';
export {
  formatGoldenReport,
  judgeDeterministic,
  runGolden,
  runGoldenCase,
  summarizeGolden,
  type GoldenOutcome,
  type GoldenSummary,
} from './run-golden';

/** Floor of the golden set (AD-131): a ratchet, it only goes up. */
export interface GoldenBaseline {
  judgeVersion: number;
  total: number;
  verdict: number;
  band: number;
  seal: number;
  mustInclude: number;
  all: number;
  adversarial: number;
}

/** Metrics below the floor, as readable lines; empty when the judge holds the baseline. */
export function belowBaseline(summary: import('./run-golden').GoldenSummary, base: GoldenBaseline): string[] {
  const now: Record<string, number> = {
    verdict: summary.verdict,
    band: summary.band,
    seal: summary.seal,
    mustInclude: summary.mustInclude,
    all: summary.all,
    adversarial: summary.adversarial.ok,
  };
  return Object.entries(now)
    .filter(([k, v]) => v < (base as unknown as Record<string, number>)[k]!)
    .map(([k, v]) => `${k}: ${v} < ${(base as unknown as Record<string, number>)[k]} (baseline)`);
}
