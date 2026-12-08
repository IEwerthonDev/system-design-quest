import { describe, expect, it } from 'vitest';
import { evaluateMission, getMission, getProblem, isSealed, localizeProblem, MISSION_FIXTURES, MISSIONS, type ArchitectureGraph, type ComponentNode, type JudgeInput, type JudgePartialResult, type JudgeResult } from '@sdq/shared';
import { judgeStructuralOnly, judgeSubmission } from './dual-judge';
import type { LlmClient } from './mock-llm-client';

const stub = (score: number): LlmClient => ({
  async completeJson<T>(): Promise<T> {
    const partial: JudgePartialResult = { score, strengths: [], criticalIssues: [], improvements: [], requirementCoverage: [], rationale: 'stub' };
    return partial as T;
  },
});

const NOTE = 'Quorum everywhere, exactly-once delivery and extra shards so it survives anything we can imagine at any scale.';

/** Same reference, plus pricey knobs that move no goal: quorum/strong reads, exactly-once, extra shards and replicas, long notes. */
function overengineer(graph: ArchitectureGraph): ArchitectureGraph {
  const tune = (node: ComponentNode): ComponentNode => {
    const c = node.config;
    const config =
      c?.kind === 'nosql_db'
        ? { ...c, consistency: 'quorum' as const, shardCount: c.shardCount * 2 }
        : c?.kind === 'sql_db'
          ? { ...c, shardCount: c.shardCount * 2, replicationFactor: Math.max(3, c.replicationFactor) }
          : c?.kind === 'mq'
            ? { ...c, delivery: 'exactly_once' as const, durability: 'disk' as const }
            : c?.kind === 'kafka'
              ? { ...c, replicationFactor: Math.max(3, c.replicationFactor), retentionHours: Math.max(24 * 30, c.retentionHours) }
              : c;
    const client = node.type === 'client_web' || node.type === 'client_mobile';
    return { ...node, ...(config ? { config } : {}), ...(client ? {} : { replicas: (node.replicas ?? 1) * 2, implementationNotes: NOTE }) };
  };
  return { ...graph, nodes: graph.nodes.map(tune) };
}

const input = (id: string, level: 'bad' | 'ok' | 'great' | 'over', locale: 'pt-BR' | 'en', signed = true): JudgeInput => ({
  problemId: id,
  requirements: signed ? localizeProblem(getProblem(id)!, locale).suggestedRequirements : { functional: [], nonFunctional: [] },
  graph: level === 'over' ? overengineer(MISSION_FIXTURES[`${id}/great`]!) : MISSION_FIXTURES[`${id}/${level}`]!,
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

  it('AD-114: in practice skipping the requirements costs nothing; in an interview it keeps the great reference from passing', () => {
    const practice = judgeStructuralOnly(input(id, 'great', 'pt-BR', false));
    expect(practice.score).toBeGreaterThanOrEqual(judgeStructuralOnly({ ...input(id, 'great', 'pt-BR', false), mode: 'interview' }).score);
    expect(practice.contract?.skipped.length).toBeGreaterThan(0);
    const interview = judgeStructuralOnly({ ...input(id, 'great', 'pt-BR', false), mode: 'interview' });
    expect(interview.verdict).not.toBe('PASS');
  });

  it('overengineering the great reference never scores higher than the reference', async () => {
    const great = judgeStructuralOnly(input(id, 'great', 'pt-BR'));
    const over = judgeStructuralOnly(input(id, 'over', 'pt-BR'));
    expect(over.score).toBeLessThanOrEqual(great.score);
    const greatAi = await judgeSubmission(input(id, 'great', 'pt-BR'), stub(70));
    const overAi = await judgeSubmission(input(id, 'over', 'pt-BR'), stub(70));
    expect(overAi.score).toBeLessThanOrEqual(greatAi.score);
  });
});
