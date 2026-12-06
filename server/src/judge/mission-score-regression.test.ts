import { describe, expect, it } from 'vitest';
import { getProblem, localizeProblem, MISSION_FIXTURES, MISSIONS, type JudgeInput, type JudgePartialResult } from '@sdq/shared';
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

describe.each(MISSIONS.map((m) => m.id))('score regression (C5): %s', (id) => {
  it.each(['pt-BR', 'en'] as const)('great reference with the right requirements passes on both paths (%s)', async (locale) => {
    const structural = judgeStructuralOnly(input(id, 'great', locale));
    expect(structural.verdict).toBe('PASS');
    expect(structural.contract?.score).toBe(100);
    const ai = await judgeSubmission(input(id, 'great', locale), stub(70));
    expect(ai.verdict).toBe('PASS');
  });

  it('bad reference fails even with every requirement and a generous AI', async () => {
    expect(judgeStructuralOnly(input(id, 'bad', 'pt-BR')).verdict).not.toBe('PASS');
    expect((await judgeSubmission(input(id, 'bad', 'pt-BR'), stub(95))).verdict).not.toBe('PASS');
  });

  it('skipping the requirements keeps even the great reference from passing on the structural path', () => {
    const result = judgeStructuralOnly(input(id, 'great', 'pt-BR', false));
    expect(result.verdict).not.toBe('PASS');
    expect(result.contract?.skipped.length).toBeGreaterThan(0);
  });
});
