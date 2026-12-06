import { describe, expect, it } from 'vitest';
import { attachBilingualCopy } from '../../i18n/localize-problem';
import { evaluateStructuralRubric } from '../../judge/evaluate-structural-rubric';
import { evaluateMission, MissionContext } from '../evaluate-mission';
import { normalizeGraph } from '../../schema/normalize-graph';
import { profileOf, SECONDS_PER_MONTH } from '../../simulation/component-profiles';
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

describe('preço ensina a lição de custo (MISSOES-V2 §10)', () => {
  const costOf = (tier: string, level: 'bad' | 'ok' | 'great') => {
    const mission = MISSIONS.find((m) => m.tier === tier)!;
    const ref = mission.references.find((r) => r.level === level)!;
    return new MissionContext(mission, normalizeGraph(MISSION_FIXTURES[ref.graphFixture]!)).scenario().evaluation().monthlyCostUsd;
  };

  it.each([
    ['F2', 'bad'],
    ['M2', 'bad'],
  ] as const)('%s: o desenho caro custa ≥ 20 %% a mais que o ótimo e estoura o teto', (tier, level) => {
    const cap = MISSIONS.find((m) => m.tier === tier)!.problem.costBudget!.monthlyUsd;
    expect(costOf(tier, level)).toBeGreaterThanOrEqual(costOf(tier, 'great') * 1.2);
    expect(costOf(tier, level)).toBeGreaterThan(cap);
  });

  it('F1: o banco à força custa mais que o desenho com cache e perde a Bolsa leve', () => {
    expect(costOf('F1', 'ok')).toBeGreaterThan(costOf('F1', 'great') * 1.05);
  });

  it('nenhum componente de borda passa de metade da conta do ótimo', () => {
    for (const mission of MISSIONS) {
      const great = mission.references.find((r) => r.level === 'great')!;
      const graph = normalizeGraph(MISSION_FIXTURES[great.graphFixture]!);
      const ev = new MissionContext(mission, graph).scenario().evaluation();
      for (const n of graph.nodes.filter((x) => ['load_balancer', 'api_gateway', 'dns', 'cdn'].includes(x.type))) {
        const reqs = (ev.runtime[n.id]?.servedRps ?? 0) * SECONDS_PER_MONTH;
        const p = profileOf(n.type);
        const cost = p.monthlyCostUsd * Math.max(1, n.replicas ?? 1) + (reqs / 1e6) * p.costPerMillionRequestsUsd;
        expect(cost / ev.monthlyCostUsd, `${mission.tier} ${n.id}`).toBeLessThan(0.5);
      }
    }
  });
});

describe('F1: Bolsa leve exige cache no caminho de leitura', () => {
  const f1 = MISSIONS.find((m) => m.tier === 'F1')!;
  const cheapDone = (graph: Parameters<typeof evaluateMission>[1]) =>
    evaluateMission(f1, graph).bonuses.find((b) => b.id === 'cheap')!.done;

  it('o ótimo com cache leva a estrela', () => {
    expect(cheapDone(MISSION_FIXTURES['url-shortener/great']!)).toBe(true);
  });

  it('o banco à força enxuto (3 partições × RF 2, 10 App Servers) segura a carga abaixo do limite de custo e mesmo assim não leva', () => {
    const lean = structuredClone(MISSION_FIXTURES['url-shortener/ok']!);
    const db = lean.nodes.find((n) => n.id === 'db')!;
    if (db.config?.kind !== 'sql_db') throw new Error('fixture sem SQL');
    db.config.shardCount = 3;
    db.config.replicationFactor = 2;
    const result = evaluateMission(f1, lean);
    const cost = new MissionContext(f1, normalizeGraph(lean)).scenario().evaluation().monthlyCostUsd;
    expect(result.steps.find((s) => s.id === 'hold')!.done).toBe(true);
    expect(cost).toBeLessThanOrEqual(3_800);
    expect(cheapDone(lean)).toBe(false);
  });
});
