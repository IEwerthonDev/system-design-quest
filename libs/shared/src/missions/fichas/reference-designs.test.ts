import { describe, expect, it } from 'vitest';
import { attachBilingualCopy } from '../../i18n/localize-problem';
import { evaluateStructuralRubric } from '../../judge/evaluate-structural-rubric';
import { evaluateMission } from '../evaluate-mission';
import { MISSION_FIXTURES, MISSIONS } from './index';

const copyOf = (m: (typeof MISSIONS)[number]) =>
  attachBilingualCopy(m.problem, {
    title: m.kind.en,
    description: m.request.en,
    constraints: [],
    suggestedRequirements: { functional: [], nonFunctional: [] },
  });

describe.each(MISSIONS.map((m) => [m.tier, m] as const))('ficha %s: desenhos de referência', (_tier, mission) => {
  for (const ref of mission.references) {
    const graph = MISSION_FIXTURES[ref.graphFixture];

    it(`${ref.level}: cumpre exatamente as metas e estrelas que a ficha diz`, () => {
      expect(graph, ref.graphFixture).toBeDefined();
      const result = evaluateMission(mission, graph!);
      expect(result.steps.filter((s) => s.done).map((s) => s.id)).toEqual(ref.expected.steps);
      expect(result.bonuses.filter((b) => b.done).map((b) => b.id)).toEqual(ref.expected.bonuses);
    });
  }

  it('ótimo cumpre o objetivo, todas as metas e estrelas, e passa na rubrica estrutural sem blocker', () => {
    const great = mission.references.find((r) => r.level === 'great')!;
    const result = evaluateMission(mission, MISSION_FIXTURES[great.graphFixture]!);
    expect(result.objectiveDone).toBe(true);
    expect(result.currentStepId).toBeNull();
    expect(result.bonuses.every((b) => b.done)).toBe(true);
    const report = evaluateStructuralRubric({ problem: copyOf(mission), graph: MISSION_FIXTURES[great.graphFixture]!, locale: 'pt-BR' });
    expect(report.blockers).toEqual([]);
    expect(report.majors).toEqual([]);
  });

  it('ruim fica sem selo: não cumpre o objetivo', () => {
    const bad = mission.references.find((r) => r.level === 'bad')!;
    expect(evaluateMission(mission, MISSION_FIXTURES[bad.graphFixture]!).objectiveDone).toBe(false);
  });

  it('toda meta tem 3 dicas, e a ficha tem 3 estrelas, 3 perguntas e 3 contas de estimativa', () => {
    expect(mission.steps.length).toBeGreaterThanOrEqual(4);
    expect(mission.steps.length).toBeLessThanOrEqual(6);
    for (const step of mission.steps) expect(step.hints.map((h) => h.level)).toEqual([1, 2, 3]);
    expect(mission.bonuses).toHaveLength(3);
    expect(mission.followUps).toHaveLength(3);
    expect(mission.estimate).toHaveLength(3);
    expect(mission.problem.id).toBe(mission.id);
  });
});
