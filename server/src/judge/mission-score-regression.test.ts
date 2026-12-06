import { describe, expect, it } from 'vitest';
import { evaluateMission, getMission, getProblem, isSealed, localizeProblem, MISSION_FIXTURES, MISSIONS, type JudgeInput, type JudgePartialResult, type JudgeResult } from '@sdq/shared';
import { judgeStructuralOnly, judgeSubmission } from './dual-judge';
import type { LlmClient } from './mock-llm-client';

const stub = (score: number): LlmClient => ({
  async completeJson<T>(): Promise<T> {
    const partial: JudgePartialResult = { score, strengths: [], criticalIssues: [], improvements: [], requirementCoverage: [], rationale: 'stub' };
    return partial as T;
  },
});

const input = (id: string, level: 'bad' | 'ok' | 'great', locale: 'pt-BR' | 'en', signed = true): JudgeInput => ({
  problemId: id,
  requirements: signed ? localizeProblem(getProblem(id)!, locale).suggestedRequirements : { functional: [], nonFunctional: [] },
  graph: MISSION_FIXTURES[`${id}/${level}`]!,
  mode: 'study',
  locale,
});

/** The one seal rule (AD-067) on the judged drawing, with the goals the engine measures. */
const sealed = (id: string, input: JudgeInput, result: Pick<JudgeResult, 'verdict' | 'score'>): boolean => {
  const e = evaluateMission(getMission(id)!, input.graph, input.locale ?? 'pt-BR');
  return isSealed({ verdict: result.verdict, score: result.score, goals: { objective: e.objectiveDone, met: e.steps.filter((st) => st.done).length, total: e.steps.length } });
};

describe.each(MISSIONS.map((m) => m.id))('score regression (C5): %s', (id) => {
  it.each(['pt-BR', 'en'] as const)('great reference with the right requirements passes on both paths (%s)', async (locale) => {
    const structural = judgeStructuralOnly(input(id, 'great', locale));
    expect(structural.verdict).toBe('PASS');
    expect(structural.contract?.score).toBe(100);
    expect(sealed(id, input(id, 'great', locale), structural)).toBe(true);
    const ai = await judgeSubmission(input(id, 'great', locale), stub(70));
    expect(ai.verdict).toBe('PASS');
    expect(sealed(id, input(id, 'great', locale), ai)).toBe(true);
  });

  it('bad reference fails even with every requirement and a generous AI', async () => {
    const structural = judgeStructuralOnly(input(id, 'bad', 'pt-BR'));
    expect(structural.verdict).not.toBe('PASS');
    expect(sealed(id, input(id, 'bad', 'pt-BR'), structural)).toBe(false);
    const ai = await judgeSubmission(input(id, 'bad', 'pt-BR'), stub(95));
    expect(ai.verdict).not.toBe('PASS');
    expect(sealed(id, input(id, 'bad', 'pt-BR'), ai)).toBe(false);
  });

  it('skipping the requirements keeps even the great reference from passing on the structural path', () => {
    const result = judgeStructuralOnly(input(id, 'great', 'pt-BR', false));
    expect(result.verdict).not.toBe('PASS');
    expect(result.contract?.skipped.length).toBeGreaterThan(0);
  });
});
