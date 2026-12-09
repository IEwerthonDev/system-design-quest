import { describe, expect, it } from 'vitest';
import { BUDGET_REFERENCE_GRAPHS, getGoldenGraph, URL_SHORTENER_ID } from '@sdq/shared';
import type { JudgeInput } from '@sdq/shared';
import type { FeedbackItem, JudgePartialResult } from '@sdq/shared';
import {
  buildRequirementCoverage,
  buildStructuralOnlyResult,
  coerceFeedbackItems,
  judgeStructuralOnly,
  judgeSubmission,
  mergeConsensus,
  normalizeJudgePartialResult,
  UnknownProblemError,
} from './dual-judge';
import type { JudgeResult } from '@sdq/shared';
import { createMockLlmClient, mockJudgePartial, type LlmClient } from './mock-llm-client';
import { buildPragmaticPrompt, buildRigorousPrompt } from './prompts';
import { combineJudgeScore, evaluateStructuralRubric, getMission, getProblem } from '@sdq/shared';

const PASS_STRENGTH: FeedbackItem = {
  title: 'LLM invented strength',
  explanation: 'Stub says architecture is excellent.',
  howToImprove: 'None',
  whyItMatters: 'Tests narrative preservation',
};

function createPassStubClient(overrides: Partial<JudgePartialResult> = {}): LlmClient {
  const partial: JudgePartialResult = {
    score: 95,
    // AD-132: AI items cite a component of the drawing and the evidence.
    strengths: [{ ...PASS_STRENGTH, nodeIds: ['golden-good-cache'], evidence: 'cache hit rate 90 %' }],
    criticalIssues: [],
    improvements: [],
    requirementCoverage: [],
    rationale: 'Stub LLM would PASS this design.',
    ...overrides,
  };
  return {
    async completeJson<T>(): Promise<T> {
      return partial as T;
    },
  };
}

/** Every suggested requirement of the shortener: the contract a careful player signs (F1). */
const SIGNED = getProblem(URL_SHORTENER_ID)!.suggestedRequirements!;

function makeInput(
  graph: JudgeInput['graph'],
  requirements: JudgeInput['requirements'] = SIGNED,
  mode: JudgeInput['mode'] = 'study',
): JudgeInput {
  return {
    problemId: URL_SHORTENER_ID,
    requirements,
    graph,
    mode,
  };
}

describe('buildRigorousPrompt / buildPragmaticPrompt', () => {
  const problem = getProblem(URL_SHORTENER_ID)!;
  const input = makeInput(getGoldenGraph('good'), {
    functional: ['Encurtar URL'],
    nonFunctional: ['Baixa latência'],
  });

  it('includes problem title and declared requirements in rigorous prompt', () => {
    const prompt = buildRigorousPrompt(problem, input);
    expect(prompt).toContain(problem.title);
    expect(prompt).toContain('Encurtar URL');
    expect(prompt).toContain('Baixa latência');
    expect(prompt).toContain('rigorous');
  });

  it('one prompt holds both readings (AD-132): rigorous and pragmatic', () => {
    const prompt = buildPragmaticPrompt(problem, input);
    expect(prompt).toContain('pragmatic');
    expect(prompt).toContain('rigorous');
    expect(prompt).toContain('trade-off');
    expect(buildRigorousPrompt(problem, input)).toBe(prompt);
  });

  it('includes hidden rubric for URL Shortener', () => {
    const prompt = buildRigorousPrompt(problem, input);
    expect(prompt).toContain('Hidden rubric');
    expect(prompt).toContain('cache_redis');
    expect(prompt).toContain('Common mistakes');
  });

  it('includes rate-limiter rubric patterns in prompt', () => {
    const rateLimiter = getProblem('rate-limiter')!;
    const prompt = buildRigorousPrompt(rateLimiter, input);
    expect(prompt).toContain('atomic increment');
    expect(prompt).toContain('api_gateway');
  });

  it('includes structural blockers and scale mandate (JR-12)', () => {
    const zoom = getProblem('zoom-conference')!;
    const prompt = buildRigorousPrompt(zoom, {
      ...input,
      problemId: 'zoom-conference',
      graph: getGoldenGraph('good'),
    });
    expect(prompt).toMatch(/BLOCKER|Must-have gaps/i);
    expect(prompt).toMatch(/Scale mandate|scale analysis/i);
    expect(prompt).toMatch(/QPS|throughput|storage|fan-out/i);
  });

  it('includes Core Hard consistency/durability/coordination cue (JR-29)', () => {
    const stripe = getProblem('stripe-payments')!;
    const prompt = buildPragmaticPrompt(stripe, {
      ...input,
      problemId: 'stripe-payments',
    });
    expect(prompt).toMatch(/consistency/i);
    expect(prompt).toMatch(/durability/i);
    expect(prompt).toMatch(/coordination/i);
  });
});

describe('buildRequirementCoverage', () => {
  it('populates every declared requirement from the graph analysis (RC-03 AC4)', async () => {
    const graph = getGoldenGraph('good');
    const rigorous = await mockJudgePartial('rigorous', graph);
    const pragmatic = await mockJudgePartial('pragmatic', graph);
    const input = makeInput(graph, {
      functional: ['Encurtar URL', 'Redirect HTTP 302'],
      nonFunctional: ['100k read RPS'],
    });

    const coverage = buildRequirementCoverage(input, rigorous, pragmatic);

    expect(coverage).toHaveLength(3);
    expect(coverage.map((item) => item.requirement)).toEqual([
      'Encurtar URL',
      'Redirect HTTP 302',
      '100k read RPS',
    ]);
    expect(coverage.slice(0, 2).every((item) => item.status !== 'missing')).toBe(true);
    expect(coverage[2]!.explanation).toMatch(/simulad|simulated/i);
    expect(coverage[2]!.explanation).toMatch(/100[.,]000 RPS/);
    expect(coverage.every((item) => item.explanation.length > 0)).toBe(true);
  });

  it('lets the LLM downgrade a covered requirement (RC-03 AC1)', async () => {
    const graph = getGoldenGraph('good');
    const rigorous = await mockJudgePartial('rigorous', graph);
    const pragmatic = await mockJudgePartial('pragmatic', graph);
    const withLlmCoverage: typeof rigorous = {
      ...rigorous,
      requirementCoverage: [
        {
          requirement: 'Encurtar URL',
          type: 'functional',
          status: 'missing',
          explanation: 'LLM found no shorten path',
        },
      ],
    };
    const input = makeInput(graph, {
      functional: ['Encurtar URL', 'Redirect HTTP 302'],
      nonFunctional: [],
    });

    const coverage = buildRequirementCoverage(input, withLlmCoverage, pragmatic);

    expect(coverage[0]).toEqual(
      expect.objectContaining({
        requirement: 'Encurtar URL',
        status: 'missing',
        explanation: 'LLM found no shorten path',
      }),
    );
    expect(coverage[1]!.status).not.toBe('missing');
  });

  it('ignores LLM upgrades above the graph analysis (RC-03 AC2)', async () => {
    const graph = getGoldenGraph('medium');
    const rigorous = await mockJudgePartial('rigorous', graph);
    const pragmatic = await mockJudgePartial('pragmatic', graph);
    const input = makeInput(graph, {
      functional: [],
      nonFunctional: ['Redirect responde em menos de 100 ms no percentil 99'],
    });
    const baseline = buildRequirementCoverage(input, rigorous, pragmatic);
    expect(baseline[0]!.status).toBe('missing');

    const optimistic: typeof rigorous = {
      ...rigorous,
      requirementCoverage: [
        {
          requirement: 'Redirect responde em menos de 100 ms no percentil 99',
          type: 'nonFunctional',
          status: 'covered',
          explanation: 'LLM claims low latency',
        },
      ],
    };

    const coverage = buildRequirementCoverage(input, optimistic, pragmatic);

    expect(coverage[0]!.status).toBe('missing');
    expect(coverage[0]!.explanation).not.toBe('LLM claims low latency');
  });

  it('matches LLM items despite case, accent and punctuation drift (RC-03 AC3)', async () => {
    const graph = getGoldenGraph('good');
    const rigorous = await mockJudgePartial('rigorous', graph);
    const pragmatic = await mockJudgePartial('pragmatic', graph);
    const input = makeInput(graph, {
      functional: ['Usuário pode encurtar uma URL longa'],
      nonFunctional: [],
    });
    const drifted: typeof rigorous = {
      ...rigorous,
      requirementCoverage: [
        {
          requirement: '  usuario pode encurtar uma url longa!  ',
          type: 'functional',
          status: 'partial',
          explanation: 'LLM saw only a partial write path',
        },
      ],
    };

    const coverage = buildRequirementCoverage(input, drifted, pragmatic);

    expect(coverage[0]).toEqual(
      expect.objectContaining({
        status: 'partial',
        explanation: 'LLM saw only a partial write path',
      }),
    );
  });

  it('falls back to a locale explanation when the LLM downgrade has none', async () => {
    const graph = getGoldenGraph('good');
    const rigorous = await mockJudgePartial('rigorous', graph);
    const pragmatic = await mockJudgePartial('pragmatic', graph);
    const input = makeInput(graph, {
      functional: ['Usuário pode encurtar uma URL longa em um link curto único'],
      nonFunctional: [],
    });
    const noExplanation = {
      ...rigorous,
      requirementCoverage: [
        {
          requirement: 'Usuário pode encurtar uma URL longa em um link curto único',
          type: 'functional',
          status: 'missing',
          explanation: '   ',
        },
      ],
    } as typeof rigorous;

    const coverage = buildRequirementCoverage(input, noExplanation, pragmatic);

    expect(coverage[0]!.status).toBe('missing');
    expect(coverage[0]!.explanation.trim().length).toBeGreaterThan(0);
  });

  it('returns empty array when no requirements were declared', async () => {
    const graph = getGoldenGraph('good');
    const rigorous = await mockJudgePartial('rigorous', graph);
    const pragmatic = await mockJudgePartial('pragmatic', graph);

    const coverage = buildRequirementCoverage(makeInput(graph, { functional: [], nonFunctional: [] }), rigorous, pragmatic);

    expect(coverage).toEqual([]);
  });
});

describe('mergeConsensus', () => {
  it('uses the lower score from both judges', async () => {
    const graph = getGoldenGraph('good');
    const rigorous = await mockJudgePartial('rigorous', graph);
    const pragmatic = await mockJudgePartial('pragmatic', graph);

    const merged = mergeConsensus(rigorous, pragmatic, makeInput(graph));

    expect(merged.score).toBe(Math.min(rigorous.score, pragmatic.score));
    expect(merged.judgeDebate.rigorous).toBe(rigorous.rationale);
    expect(merged.judgeDebate.pragmatic).toBe(pragmatic.rationale);
  });

  it('tolerates LLM partials missing requirementCoverage arrays (prod 500 regression)', () => {
    const graph = getGoldenGraph('good');
    const malformed = {
      score: 72,
      strengths: [],
      criticalIssues: [],
      improvements: [],
      rationale: 'Coverage omitted by model',
    } as unknown as JudgePartialResult;

    const merged = mergeConsensus(
      malformed,
      { ...malformed, score: 80 },
      makeInput(graph, {
        functional: ['Encurtar URL'],
        nonFunctional: [],
      }),
    );

    expect(merged.score).toBe(72);
    expect(merged.requirementCoverage).toEqual([
      expect.objectContaining({
        requirement: 'Encurtar URL',
        status: 'covered',
      }),
    ]);
  });
});

describe('coerceFeedbackItems (RC-04)', () => {
  it('turns plain strings into FeedbackItem without severity', () => {
    const items = coerceFeedbackItems(['Load balancer é ponto único de falha']);

    expect(items).toEqual([
      {
        title: 'Load balancer é ponto único de falha',
        explanation: 'Load balancer é ponto único de falha',
        howToImprove: '',
        whyItMatters: '',
      },
    ]);
    expect(items[0]!.severity).toBeUndefined();
  });

  it('fills missing fields and preserves severity and related components', () => {
    const items = coerceFeedbackItems([
      { title: 'Sem cache', severity: 'blocker', relatedComponents: ['cache_redis', 7] },
      { explanation: 'Somente explicação' },
      { title: 'Ignora severidade inválida', severity: 'catastrophic' },
    ]);

    expect(items[0]).toEqual({
      title: 'Sem cache',
      explanation: '',
      howToImprove: '',
      whyItMatters: '',
      // AD-132: the AI can never create a blocker.
      severity: 'major',
      relatedComponents: ['cache_redis'],
    });
    expect(items[1]).toEqual(
      expect.objectContaining({ title: 'Somente explicação', explanation: 'Somente explicação' }),
    );
    expect(items[2]!.severity).toBeUndefined();
  });

  it('drops entries that are neither strings nor usable objects', () => {
    expect(coerceFeedbackItems([null, 7, '', '   ', {}, [], undefined])).toEqual([]);
    expect(coerceFeedbackItems('not an array')).toEqual([]);
  });

  it('drops uncited string items (AD-132) and keeps the verdict', async () => {
    const client: LlmClient = {
      async completeJson<T>(): Promise<T> {
        return {
          score: 95,
          strengths: ['Cache Redis no caminho de leitura'],
          criticalIssues: ['Load balancer sem redundância'],
          improvements: ['Adicionar réplica do LB'],
          requirementCoverage: [],
          rationale: 'Modelo respondeu com strings. Análise de escala: 100k RPS de leitura.',
        } as T;
      },
    };

    const result = await judgeSubmission(makeInput(getGoldenGraph('good')), client);

    expect(result.verdict).toBe('PASS');
    expect(result.criticalIssues.some((issue) => issue.title === 'Load balancer sem redundância')).toBe(false);
    expect(result.strengths.every((item) => item.title.length > 0)).toBe(true);
  });
});

describe('normalizeJudgePartialResult', () => {
  it('coerces omitted and non-array list fields to empty arrays', () => {
    const normalized = normalizeJudgePartialResult({
      score: 55.7,
      requirementCoverage: { not: 'an array' },
      strengths: 'oops',
    });

    expect(normalized).toEqual({
      score: 56,
      strengths: [],
      criticalIssues: [],
      improvements: [],
      requirementCoverage: [],
      rationale: '',
    });
  });
});

describe('judgeSubmission with malformed LLM JSON shape', () => {
  it('returns 200-path JudgeResult when requirementCoverage is missing', async () => {
    const client: LlmClient = {
      async completeJson<T>(): Promise<T> {
        return {
          score: 70,
          strengths: [],
          criticalIssues: [],
          improvements: [],
          rationale: 'No coverage field',
        } as T;
      },
    };

    const result = await judgeSubmission(makeInput(getGoldenGraph('good'), { functional: [], nonFunctional: [] }, 'interview'), client);

    expect(result.score).toBeLessThanOrEqual(70);
    expect(result.requirementCoverage).toEqual([]);
    expect(result.judgeDebate.rigorous).toBe('No coverage field');
  });
});

describe('judgeStructuralOnly', () => {
  it('names missing components readably and never ends the next step with a loose dash', () => {
    for (const locale of ['en', 'pt-BR'] as const) {
      const result = judgeStructuralOnly({
        problemId: URL_SHORTENER_ID,
        requirements: { functional: [], nonFunctional: [] },
        graph: { nodes: [{ id: 'c', type: 'client_web', label: 'Client', position: { x: 0, y: 0 } }], edges: [] },
        mode: 'study',
        locale,
      });
      const texts = [
        result.nextStep,
        ...result.criticalIssues.flatMap((i) => [i.title, i.explanation, i.howToImprove]),
      ].join('\n');
      expect(texts).not.toMatch(/\b(load_balancer|app_server|sql_db|cache_redis|nosql_db)\b/);
      expect(result.nextStep.trim()).not.toMatch(/—$/);
    }
  });

  it('omits the dash when the first critical issue has no how-to-improve text', () => {
    const input: JudgeInput = {
      problemId: URL_SHORTENER_ID,
      requirements: { functional: [], nonFunctional: [] },
      graph: getGoldenGraph('good'),
      mode: 'study',
      locale: 'en',
    };
    const result = buildStructuralOnlyResult(
      {
        problemId: URL_SHORTENER_ID,
        depth: 'baseline',
        scoreHint: 40,
        scoreBeforeBudget: 40,
        blockers: [{ title: 'No cache', explanation: 'x', howToImprove: '', whyItMatters: 'y', severity: 'blocker' }],
        majors: [],
        strengths: [],
        scaleChecklistLines: ['line'],
        codes: [],
        budget: null,
        goals: null,
        checklistScore: 40,
      },
      input,
    );
    expect(result.nextStep).toBe('Start with: No cache');
  });

  it('FAILS shortener-good graph on zoom-conference with missing_component codes', () => {
    const result = judgeStructuralOnly({
      problemId: 'zoom-conference',
      requirements: { functional: [], nonFunctional: [] },
      graph: getGoldenGraph('good'),
      mode: 'study',
      locale: 'en',
    });

    expect(result.verdict).toBe('FAIL');
    expect(result.structuralCodes).toContain('missing_component');
    expect(result.criticalIssues.some((i) => i.severity === 'blocker')).toBe(true);
    expect(result.scaleNarrative.length).toBeGreaterThan(0);
    expect(result.summary).toContain('LLM_API_KEY');
  });

  it('PASSes url-shortener good graph on structural Baseline', () => {
    const result = judgeStructuralOnly({
      problemId: URL_SHORTENER_ID,
      requirements: SIGNED,
      graph: getGoldenGraph('good'),
      mode: 'study',
      locale: 'en',
    });

    expect(result.verdict).toBe('PASS');
    expect(result.structuralCodes ?? []).not.toContain('missing_component');
    expect(result.scaleNarrative.length).toBeGreaterThan(0);
  });

  it('grades coverage per requirement instead of all-covered on a PASS graph (RC-03)', () => {
    const result = judgeStructuralOnly({
      problemId: URL_SHORTENER_ID,
      requirements: {
        functional: ['Usuário pode encurtar uma URL longa'],
        // AD-129: the good graph now holds 99.9 % for real; five nines it does not.
        nonFunctional: ['Disponibilidade de 99,999%'],
      },
      graph: getGoldenGraph('good'),
      mode: 'study',
      locale: 'pt-BR',
    });

    expect(result.verdict).toBe('PASS');
    expect(result.requirementCoverage.map((item) => item.status)).toEqual(['covered', 'missing']);
  });

  it('in an interview requirements weigh on the score on both paths (C5, AD-114): skipping or promising out of scope costs', async () => {
    const graph = getGoldenGraph('good');
    const decoy = getMission(URL_SHORTENER_ID)!.contract.decoys[0]!;
    const withDecoy = { ...SIGNED, [decoy.type]: [...SIGNED[decoy.type], decoy.text['pt-BR']] };

    const signed = judgeStructuralOnly(makeInput(graph, SIGNED, 'interview'));
    const skipped = judgeStructuralOnly(makeInput(graph, { functional: [], nonFunctional: [] }, 'interview'));
    const decoyed = judgeStructuralOnly(makeInput(graph, withDecoy, 'interview'));
    expect(signed.score).toBeGreaterThan(decoyed.score);
    expect(decoyed.score).toBeGreaterThan(skipped.score);
    expect(skipped.contract?.skipped.length).toBe(signed.contract?.suggestedTotal);
    expect(decoyed.contract?.clauses.find((c) => c.source === 'decoy')?.explanation).toBe(decoy.why['pt-BR']);

    const client = createPassStubClient();
    const llmSigned = await judgeSubmission(makeInput(graph, SIGNED, 'interview'), client);
    const llmSkipped = await judgeSubmission(makeInput(graph, { functional: [], nonFunctional: [] }, 'interview'), client);
    expect(llmSigned.score).toBeGreaterThan(llmSkipped.score);
  });

  it('in practice the contract is a bonus (AD-114): skipping never scores below the design alone', () => {
    const graph = getGoldenGraph('good');
    const signed = judgeStructuralOnly(makeInput(graph));
    const skipped = judgeStructuralOnly(makeInput(graph, { functional: [], nonFunctional: [] }));
    expect(signed.score).toBeGreaterThanOrEqual(skipped.score);
    expect(skipped.score).toBeGreaterThan(judgeStructuralOnly(makeInput(graph, { functional: [], nonFunctional: [] }, 'interview')).score);
  });
});

describe('judgeSubmission', () => {
  const client = createMockLlmClient();

  it('returns PASS or PARTIAL with score ≥ 70 for good golden graph', async () => {
    const result = await judgeSubmission(makeInput(getGoldenGraph('good')), client);

    expect(result.score).toBeGreaterThanOrEqual(70);
    expect(['PASS', 'PARTIAL']).toContain(result.verdict);
    expect(result.summary.length).toBeGreaterThan(0);
    expect(result.nextStep.length).toBeGreaterThan(0);
  });

  it('returns FAIL for bad golden graph', async () => {
    const result = await judgeSubmission(makeInput(getGoldenGraph('bad')), client);

    expect(result.verdict).toBe('FAIL');
    expect(result.criticalIssues.some((issue) => issue.severity === 'blocker')).toBe(true);
  });

  it('returns PARTIAL or FAIL for medium golden graph', async () => {
    const result = await judgeSubmission(makeInput(getGoldenGraph('medium')), client);

    expect(['PARTIAL', 'FAIL']).toContain(result.verdict);
    expect(result.criticalIssues.some((issue) => issue.title.includes('cache'))).toBe(true);
  });

  it('throws UnknownProblemError for invalid problemId', async () => {
    await expect(
      judgeSubmission({ ...makeInput(getGoldenGraph('good')), problemId: 'unknown-problem' }, client),
    ).rejects.toBeInstanceOf(UnknownProblemError);
  });

  it('includes requirement coverage when requirements are declared', async () => {
    const result = await judgeSubmission(
      makeInput(getGoldenGraph('good'), {
        functional: ['Gerar link curto'],
        nonFunctional: ['Disponibilidade de 99,999%'],
      }),
      client,
    );

    expect(result.requirementCoverage).toEqual([
      expect.objectContaining({
        requirement: 'Gerar link curto',
        type: 'functional',
        status: 'covered',
      }),
      expect.objectContaining({
        requirement: 'Disponibilidade de 99,999%',
        type: 'nonFunctional',
        status: 'missing',
      }),
    ]);
  });

  it('FAILS when stub LLM returns PASS but structural blockers exist (JR-11)', async () => {
    const result = await judgeSubmission(
      {
        problemId: 'zoom-conference',
        requirements: { functional: [], nonFunctional: [] },
        graph: getGoldenGraph('good'),
        mode: 'study',
        locale: 'en',
      },
      createPassStubClient(),
    );

    expect(result.verdict).toBe('FAIL');
    expect(result.criticalIssues.some((i) => i.severity === 'blocker')).toBe(true);
    expect(result.structuralCodes).toContain('missing_component');
  });

  it('preserves LLM narrative fields when structural has no blockers (JR-12)', async () => {
    const result = await judgeSubmission(makeInput(getGoldenGraph('good')), createPassStubClient());

    expect(result.verdict).toBe('PASS');
    expect(result.score).toBe(combineJudgeScore({ structural: 100, contract: result.contract!.score, llm: 95 }));
    expect(result.strengths).toEqual(
      expect.arrayContaining([expect.objectContaining({ title: PASS_STRENGTH.title })]),
    );
    expect(result.judgeDebate.rigorous).toContain('Stub LLM would PASS');
    expect(result.judgeDebate.pragmatic).toContain('Stub LLM would PASS');
    expect(result.scaleNarrative.length).toBeGreaterThan(0);
  });
});

describe('cost budget in the dual judge (AD-051, C5)', () => {
  const budgetInput = (problemId: string, graph: JudgeInput['graph']): JudgeInput => ({
    problemId,
    requirements: getProblem(problemId)!.suggestedRequirements!,
    graph,
    mode: 'study',
    locale: 'pt-BR',
  });
  const pricier = (problemId: string, appReplicas: number): JudgeInput['graph'] => {
    const g = BUDGET_REFERENCE_GRAPHS[problemId]!;
    return { ...g, nodes: g.nodes.map((n) => (n.id === 'app' ? { ...n, replicas: appReplicas } : n)) };
  };

  it('AC2: a hard cap exceeded fails even when the LLM returns 95', async () => {
    const result = await judgeSubmission(budgetInput('ticketmaster', pricier('ticketmaster', 20)), createPassStubClient());
    expect(result.structuralCodes).toContain('COST_OVER_BUDGET');
    expect(result.criticalIssues.some((i) => i.severity === 'blocker' && i.title.startsWith('Acima do teto'))).toBe(true);
    expect(result.verdict).toBe('FAIL');
    expect(result.budget?.status).toBe('over');
  });

  it('AC3: a soft cap exceeded takes the penalty off the consensus score', async () => {
    const result = await judgeSubmission(budgetInput('pastebin', pricier('pastebin', 22)), createPassStubClient());
    expect(result.budget?.status).toBe('over');
    const penalty = result.budget!.penalty;
    expect(penalty).toBeGreaterThan(0);
    const structural = evaluateStructuralRubric({ problem: getProblem('pastebin')!, graph: pricier('pastebin', 22), locale: 'pt-BR' });
    expect(result.score).toBe(combineJudgeScore({ structural: structural.scoreBeforeBudget, contract: result.contract!.score, llm: 95, budgetPenalty: penalty }));
    expect(result.criticalIssues.some((i) => i.severity === 'major' && i.title.startsWith('Acima do teto'))).toBe(true);
  });

  it('reports the budget on a passing design and keeps the LLM score', async () => {
    const result = await judgeSubmission(budgetInput('pastebin', BUDGET_REFERENCE_GRAPHS['pastebin']!), createPassStubClient());
    expect(result.budget).toMatchObject({ status: expect.stringMatching(/under|near/), penalty: 0 });
    const structural = evaluateStructuralRubric({ problem: getProblem('pastebin')!, graph: BUDGET_REFERENCE_GRAPHS['pastebin']!, locale: 'pt-BR' });
    expect(result.score).toBe(combineJudgeScore({ structural: structural.scoreBeforeBudget, contract: result.contract!.score, llm: 95 }));
  });

  it('structural-only path also carries the budget and the penalty', () => {
    const result = judgeStructuralOnly(budgetInput('pastebin', pricier('pastebin', 22)));
    expect(result.budget?.penalty).toBeGreaterThan(0);
  });

  it('AC6: quests without a cap carry no budget field', () => {
    // AD-130: F1 has a soft cap now; an archived quest without one still carries no budget field.
    const result = judgeStructuralOnly({ ...makeInput(getGoldenGraph('good')), problemId: 'zoom-conference' });
    expect('budget' in result).toBe(false);
  });
});
