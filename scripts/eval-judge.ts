/**
 * Golden set of the judge (AD-131).
 *
 *   npm run eval:judge                         deterministic path: matrix + fails below golden/baseline.json
 *   npm run eval:judge -- --write-baseline     raises the floor to the current result (ratchet: never lower it by hand)
 *   npm run eval:judge -- --llm --runs 3       manual: the real AI on every case, N runs each (needs LLM_API_KEY;
 *                                              LLM_BASE_URL / LLM_MODEL optional). Reports mean, deviation and verdict flips.
 *   --out <file>                               also writes the report to a file (the CI artifact).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { belowBaseline, formatGoldenReport, GOLDEN_CASES, runGolden, type GoldenBaseline } from '../libs/shared/src/judge/golden';
import { JUDGE_VERSION } from '../libs/shared/src/judge/mission-goals';
import type { JudgeInput, Verdict } from '../libs/shared/src/schema/judge';
import { judgeSubmission } from '../server/src/judge/dual-judge';
import { createLlmClient } from '../server/src/judge/llm-client';

const BASELINE = path.resolve(__dirname, '../libs/shared/src/judge/golden/baseline.json');

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const has = (name: string) => process.argv.includes(name);

function output(text: string): void {
  console.log(text);
  const out = arg('--out');
  if (out) writeFileSync(out, `${text}\n`);
}

function deterministic(): number {
  const started = Date.now();
  const { outcomes, summary } = runGolden(GOLDEN_CASES);
  const base = JSON.parse(readFileSync(BASELINE, 'utf8')) as GoldenBaseline & { note?: string };
  const report = `${formatGoldenReport(outcomes, summary)}\n\njuiz v${JUDGE_VERSION} · ${GOLDEN_CASES.length} casos em ${Date.now() - started} ms`;
  if (has('--write-baseline')) {
    const next: GoldenBaseline & { note?: string } = {
      note: base.note,
      judgeVersion: JUDGE_VERSION,
      total: summary.total,
      verdict: summary.verdict,
      band: summary.band,
      seal: summary.seal,
      mustInclude: summary.mustInclude,
      all: summary.all,
      adversarial: summary.adversarial.ok,
    };
    writeFileSync(BASELINE, `${JSON.stringify(next, null, 2)}\n`);
    output(`${report}\n\nbaseline gravado em ${path.relative(process.cwd(), BASELINE)}`);
    return 0;
  }
  const below = belowBaseline(summary, base);
  output(below.length === 0 ? `${report}\n\nOK: no baseline ou acima.` : `${report}\n\nABAIXO DO BASELINE:\n${below.join('\n')}`);
  return below.length === 0 ? 0 : 1;
}

function stats(values: number[]): { mean: number; sd: number } {
  const mean = values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, values.length));
  return { mean: Math.round(mean * 10) / 10, sd: Math.round(sd * 10) / 10 };
}

async function withLlm(): Promise<number> {
  const apiKey = process.env.LLM_API_KEY?.trim();
  if (!apiKey) {
    console.error('--llm precisa de LLM_API_KEY no ambiente.');
    return 2;
  }
  const runs = Math.max(1, Number(arg('--runs') ?? 3));
  const client = createLlmClient({ apiKey, baseUrl: process.env.LLM_BASE_URL, model: process.env.LLM_MODEL, timeoutMs: 60_000 });
  const lines = ['caso'.padEnd(34) + 'esperado'.padEnd(14) + 'vereditos'.padEnd(22) + 'nota média ± dp   flip  acerto'];
  let right = 0;
  let flips = 0;
  let failures = 0;
  for (const c of GOLDEN_CASES) {
    const verdicts: Verdict[] = [];
    const scores: number[] = [];
    for (let i = 0; i < runs; i++) {
      const input: JudgeInput = { problemId: c.missionId, requirements: { functional: [], nonFunctional: [] }, graph: c.graph(), mode: 'study', locale: 'pt-BR' };
      try {
        const r = await judgeSubmission(input, client);
        verdicts.push(r.verdict);
        scores.push(r.score);
      } catch (err) {
        failures += 1;
        console.error(`${c.id}: ${(err as Error).message}`);
      }
    }
    const flip = new Set(verdicts).size > 1;
    const ok = verdicts.length > 0 && verdicts.every((v) => c.expect.verdicts.includes(v));
    if (flip) flips += 1;
    if (ok) right += 1;
    const { mean, sd } = stats(scores);
    lines.push(
      c.id.padEnd(34) + c.expect.verdicts.join('|').padEnd(14) + verdicts.join(',').padEnd(22) + `${mean} ± ${sd}`.padEnd(18) + (flip ? 'sim   ' : 'não   ') + (ok ? 'ok' : 'ERR'),
    );
  }
  lines.push('', `IA: ${right}/${GOLDEN_CASES.length} casos com veredito certo em todas as ${runs} rodadas · ${flips} com flip · ${failures} chamadas falharam · juiz v${JUDGE_VERSION}`);
  output(lines.join('\n'));
  return 0;
}

const run = has('--llm') ? withLlm() : Promise.resolve(deterministic());
run.then((code) => process.exit(code)).catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
