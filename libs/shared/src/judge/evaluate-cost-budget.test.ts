import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import type { Problem } from '../schema/problem';
import { getProblem, listArchivedProblems, listProblems } from '../problems/index';
import { getMission, MISSION_FIXTURES } from '../missions/fichas';
import { BUDGET_REFERENCE_GRAPHS } from '../problems/budget-fixtures';
import { evaluateCostBudget, formatUsd, withBudgetWorkload } from './evaluate-cost-budget';
import { evaluateStructuralRubric } from './evaluate-structural-rubric';
import { evaluateSimulation } from '../simulation/evaluate-simulation';
import { normalizeGraph } from '../schema/normalize-graph';

const base = getProblem('ticketmaster')!;
const reference = BUDGET_REFERENCE_GRAPHS['ticketmaster']!;

function withCap(problem: Problem, monthlyUsd: number, enforcement: 'hard' | 'soft', requireCapacity?: boolean): Problem {
  return { ...problem, costBudget: { ...problem.costBudget!, monthlyUsd, enforcement, requireCapacity } };
}

function referenceCost(problem: Problem, graph: ArchitectureGraph): number {
  return evaluateSimulation(withBudgetWorkload(normalizeGraph(graph), problem.costBudget!.workload), null).monthlyCostUsd;
}

describe('evaluateCostBudget (AD-051)', () => {
  it('returns null for quests without a cap', () => {
    const noCap = { ...getProblem('url-shortener')!, costBudget: undefined };
    expect(evaluateCostBudget(noCap, reference, 'pt-BR')).toBeNull();
  });

  it('AC1: cost under the cap with capacity → no issue, status under or near', () => {
    const report = evaluateCostBudget(base, reference, 'pt-BR')!;
    expect(report.issue).toBeNull();
    expect(report.capacityOk).toBe(true);
    expect(['under', 'near']).toContain(report.status);
  });

  it('AC2: hard cap exceeded → blocker COST_OVER_BUDGET in the structural report', () => {
    const cost = referenceCost(base, reference);
    const problem = withCap(base, Math.floor(cost / 2), 'hard');
    const structural = evaluateStructuralRubric({ problem, graph: reference, locale: 'pt-BR' });
    expect(structural.codes).toContain('COST_OVER_BUDGET');
    expect(structural.blockers.some((b) => b.title.startsWith('Acima do teto de custo'))).toBe(true);
  });

  it('AC3: soft cap at 110% → penalty 5 and a major issue', () => {
    const cost = referenceCost(base, reference);
    const problem = withCap(base, cost / 1.1, 'soft');
    const report = evaluateCostBudget(problem, reference, 'en')!;
    expect(report.overPct).toBeCloseTo(10, 0);
    expect(report.penalty).toBe(5);
    expect(report.issue?.severity).toBe('major');
    const clean = evaluateStructuralRubric({ problem: base, graph: reference, locale: 'en' });
    const penalised = evaluateStructuralRubric({ problem, graph: reference, locale: 'en' });
    expect(penalised.majors.length).toBe(clean.majors.length + 1);
    expect(penalised.scoreHint).toBe(clean.scoreHint - 5);
  });

  it('caps the soft penalty at 20', () => {
    const problem = withCap(base, 100, 'soft');
    expect(evaluateCostBudget(problem, reference, 'en')!.penalty).toBe(20);
  });

  it('AC4: the player slider does not change the cost', () => {
    const a = evaluateCostBudget(base, { ...reference, simulation: { running: true, speed: 5, traffic: 5, readRatio: 10 } }, 'en')!;
    const b = evaluateCostBudget(base, { ...reference, simulation: { running: false, speed: 1, traffic: 1, readRatio: 99, rps: 300 } }, 'en')!;
    expect(a.costUsd).toBe(b.costUsd);
    expect(a.costUsd).toBeGreaterThan(0);
  });

  it('AC5: requireCapacity and headroom < 1 → blocker BUDGET_CAPACITY naming the bottleneck', () => {
    const starved: ArchitectureGraph = {
      ...reference,
      nodes: reference.nodes.map((n) => (n.id === 'app' ? { ...n, replicas: 1 } : n)),
    };
    const report = evaluateCostBudget(base, starved, 'pt-BR')!;
    expect(report.capacityOk).toBe(false);
    expect(report.codes).toContain('BUDGET_CAPACITY');
    expect(report.issues.find((i) => i.severity === 'blocker')?.title).toContain('App Server');
    const structural = evaluateStructuralRubric({ problem: base, graph: starved, locale: 'pt-BR' });
    expect(structural.codes).toContain('BUDGET_CAPACITY');
  });

  it('skips the capacity check when requireCapacity is false', () => {
    const problem = withCap(base, base.costBudget!.monthlyUsd, 'hard', false);
    const starved = { ...reference, nodes: reference.nodes.map((n) => (n.id === 'app' ? { ...n, replicas: 1 } : n)) };
    expect(evaluateCostBudget(problem, starved, 'en')!.capacityOk).toBeNull();
  });

  it('rounds overPct to one decimal and formats money per locale', () => {
    const problem = withCap(base, 1000, 'soft');
    const report = evaluateCostBudget(problem, reference, 'en')!;
    expect(report.overPct).toBe(Math.round((report.costUsd / 1000 - 1) * 1000) / 10);
    expect(formatUsd(1240, 'pt-BR')).toBe('$1.240');
    expect(formatUsd(1240, 'en')).toBe('$1,240');
  });

  it('an empty canvas has no budget issue (the empty-canvas rule already fails it)', () => {
    const report = evaluateCostBudget(base, { nodes: [], edges: [] }, 'en')!;
    expect(report.costUsd).toBe(0);
    expect(report.issues).toEqual([]);
  });
});

describe('budget catalogue (AC8)', () => {
  const budgeted = [...listProblems(), ...listArchivedProblems()].filter((p) => p.costBudget);
  const referenceOf = (id: string) => {
    const great = getMission(id)?.references.find((r) => r.level === 'great');
    return great ? MISSION_FIXTURES[great.graphFixture] : BUDGET_REFERENCE_GRAPHS[id];
  };

  it('has at least four budget quests, one with a hard cap', () => {
    expect(budgeted.length).toBeGreaterThanOrEqual(4);
    expect(budgeted.some((p) => p.costBudget!.enforcement === 'hard')).toBe(true);
  });

  it.each(budgeted.map((p) => [p.id, p] as const))('%s: the reference design passes its own budget and rubric', (id, problem) => {
    const graph = referenceOf(id);
    expect(graph, `missing reference graph for ${id}`).toBeDefined();
    const report = evaluateCostBudget(problem, graph!, 'pt-BR')!;
    expect(report.issues).toEqual([]);
    const ratio = problem.costBudget!.monthlyUsd / report.costUsd;
    expect(ratio).toBeGreaterThanOrEqual(1.15);
    expect(ratio).toBeLessThanOrEqual(1.35);
    expect(problem.costBudget!.monthlyUsd % 50).toBe(0);
    const structural = evaluateStructuralRubric({ problem, graph: graph!, locale: 'pt-BR' });
    expect(structural.blockers).toEqual([]);
  });
});
