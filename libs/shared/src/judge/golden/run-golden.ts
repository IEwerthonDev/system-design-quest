import type { ArchitectureGraph } from '../../schema/architecture-graph';
import type { Verdict } from '../../schema/judge';
import { getProblem } from '../../problems';
import { getMission } from '../../missions/fichas';
import { evaluateMission } from '../../missions/evaluate-mission';
import { isSealed } from '../../progress/seal';
import { applyVerdictRules } from '../apply-verdict';
import { combineJudgeScore } from '../combine-score';
import { evaluateStructuralRubric } from '../evaluate-structural-rubric';
import type { GoldenCase } from './cases';

/** What the deterministic judge gave one golden case, and which parts of the label it got right. */
export interface GoldenOutcome {
  id: string;
  missionId: string;
  source: string;
  verdict: Verdict;
  score: number;
  sealed: boolean;
  codes: string[];
  verdictOk: boolean;
  bandOk: boolean;
  sealOk: boolean;
  missing: string[];
  /** Verdict, band, seal and every required code right. */
  ok: boolean;
}

export interface GoldenSummary {
  total: number;
  verdict: number;
  band: number;
  seal: number;
  mustInclude: number;
  all: number;
  /** The audit's 21 adversarial cases (`source: audit-N`), fully right. */
  adversarial: { total: number; ok: number };
  /** Expected verdicts (the label, e.g. "PARTIAL|FAIL") × obtained verdict. */
  confusion: Record<string, Record<Verdict, number>>;
}

/** The deterministic path of the judge (structural, no AI, no contract), like the production fallback. */
export function judgeDeterministic(missionId: string, graph: ArchitectureGraph): { verdict: Verdict; score: number; sealed: boolean; codes: string[]; structural: number } {
  const problem = getProblem(missionId)!;
  const report = evaluateStructuralRubric({ problem, graph, locale: 'pt-BR' });
  const score = combineJudgeScore({ structural: report.scoreBeforeBudget, contract: null, llm: null, budgetPenalty: report.budget?.penalty ?? 0 });
  const verdict = applyVerdictRules(score, [...report.blockers, ...report.majors]);
  const mission = getMission(missionId);
  const ev = mission ? evaluateMission(mission, graph, 'pt-BR') : null;
  const goals = ev ? { objective: ev.objectiveDone, met: ev.steps.filter((s) => s.done).length, total: ev.steps.length } : null;
  return { verdict, score, sealed: isSealed({ verdict, score, goals }), codes: report.codes, structural: report.scoreBeforeBudget };
}

export function runGoldenCase(c: GoldenCase): GoldenOutcome {
  const r = judgeDeterministic(c.missionId, c.graph());
  const verdictOk = c.expect.verdicts.includes(r.verdict);
  const bandOk = r.score >= c.expect.band[0] && r.score <= c.expect.band[1];
  const sealOk = r.sealed === c.expect.sealed;
  const missing = (c.expect.mustInclude ?? []).filter((code) => !r.codes.includes(code));
  return {
    id: c.id,
    missionId: c.missionId,
    source: c.source,
    verdict: r.verdict,
    score: r.score,
    sealed: r.sealed,
    codes: r.codes,
    verdictOk,
    bandOk,
    sealOk,
    missing,
    ok: verdictOk && bandOk && sealOk && missing.length === 0,
  };
}

export function summarizeGolden(cases: readonly GoldenCase[], outcomes: readonly GoldenOutcome[]): GoldenSummary {
  const blank = (): Record<Verdict, number> => ({ PASS: 0, PARTIAL: 0, FAIL: 0 });
  const confusion: GoldenSummary['confusion'] = {};
  cases.forEach((c, i) => {
    const key = c.expect.verdicts.join('|');
    (confusion[key] ??= blank())[outcomes[i]!.verdict] += 1;
  });
  const adv = outcomes.filter((o) => o.source.startsWith('audit-'));
  return {
    total: outcomes.length,
    verdict: outcomes.filter((o) => o.verdictOk).length,
    band: outcomes.filter((o) => o.bandOk).length,
    seal: outcomes.filter((o) => o.sealOk).length,
    mustInclude: outcomes.filter((o) => o.missing.length === 0).length,
    all: outcomes.filter((o) => o.ok).length,
    adversarial: { total: adv.length, ok: adv.filter((o) => o.ok).length },
    confusion,
  };
}

export function runGolden(cases: readonly GoldenCase[]): { outcomes: GoldenOutcome[]; summary: GoldenSummary } {
  const outcomes = cases.map(runGoldenCase);
  return { outcomes, summary: summarizeGolden(cases, outcomes) };
}

/** Plain-text matrix for the terminal and the CI artifact. */
export function formatGoldenReport(outcomes: readonly GoldenOutcome[], summary: GoldenSummary): string {
  const lines: string[] = [];
  lines.push('caso'.padEnd(34) + 'origem'.padEnd(10) + 'veredito'.padEnd(10) + 'nota'.padEnd(6) + 'selo'.padEnd(6) + 'acerto');
  for (const o of outcomes) {
    const marks = `${o.verdictOk ? 'V' : 'v'}${o.bandOk ? 'F' : 'f'}${o.sealOk ? 'S' : 's'}${o.missing.length === 0 ? 'A' : 'a'}`;
    const miss = o.missing.length > 0 ? ` falta: ${o.missing.join(', ')}` : '';
    lines.push(o.id.padEnd(34) + o.source.padEnd(10) + o.verdict.padEnd(10) + String(o.score).padEnd(6) + (o.sealed ? 'sim' : 'não').padEnd(6) + `${o.ok ? 'ok ' : 'ERR'} ${marks}${miss}`);
  }
  lines.push('');
  lines.push('V=veredito F=faixa S=selo A=achados (maiúscula = certo)');
  lines.push(`veredito ${summary.verdict}/${summary.total} · faixa ${summary.band}/${summary.total} · selo ${summary.seal}/${summary.total} · achados ${summary.mustInclude}/${summary.total} · tudo certo ${summary.all}/${summary.total}`);
  lines.push(`adversariais da auditoria: ${summary.adversarial.ok}/${summary.adversarial.total}`);
  lines.push('');
  lines.push('matriz (linha = esperado, coluna = obtido)');
  lines.push('esperado        PASS  PARTIAL  FAIL');
  for (const [exp, row] of Object.entries(summary.confusion).sort()) {
    lines.push(`${exp.padEnd(14)}  ${String(row.PASS).padStart(4)}  ${String(row.PARTIAL).padStart(7)}  ${String(row.FAIL).padStart(4)}`);
  }
  return lines.join('\n');
}
