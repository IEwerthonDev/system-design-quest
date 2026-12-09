import { describe, expect, it } from 'vitest';
import { applyVerdictRules } from './apply-verdict';
import { evaluateStructuralRubric } from './evaluate-structural-rubric';
import { evaluateMissionGoals, GOAL_BLOCKER_CEILING, goalCeiling, JUDGE_VERSION, OPEN_OBJECTIVE_CEILING, OPEN_STEP_CEILING } from './mission-goals';
import { getProblem } from '../problems';
import { getMission, MISSION_FIXTURES, MISSIONS } from '../missions/fichas';
import type { ArchitectureGraph } from '../schema/architecture-graph';

const clone = (key: string): ArchitectureGraph => structuredClone(MISSION_FIXTURES[key]!);

function judge(missionId: string, graph: ArchitectureGraph) {
  const report = evaluateStructuralRubric({ problem: getProblem(missionId)!, graph, locale: 'pt-BR' });
  const score = Math.max(0, report.scoreBeforeBudget - (report.budget?.penalty ?? 0));
  return { report, score, verdict: applyVerdictRules(score, [...report.blockers, ...report.majors]) };
}

describe('metas da missão dentro da nota (AD-129)', { timeout: 20_000 }, () => {
  it('o juiz está na versão 2', () => {
    expect(JUDGE_VERSION).toBe(2);
  });

  it.each(MISSIONS.map((m) => m.id))('%s: ótimo 100/PASS, e a nota cresce ruim < ok < ótimo', (id) => {
    const bad = judge(id, clone(`${id}/bad`));
    const ok = judge(id, clone(`${id}/ok`));
    const great = judge(id, clone(`${id}/great`));
    expect(great.score).toBe(100);
    expect(great.verdict).toBe('PASS');
    expect(great.report.goals!.goalScore).toBe(100);
    expect(bad.score).toBeLessThan(ok.score);
    expect(ok.score).toBeLessThan(great.score);
    expect(bad.verdict).toBe('FAIL');
    expect(ok.verdict).not.toBe('PASS');
  });

  it('gradação: os "ok" das 5 missões não caem em patamares fixos (55/100)', () => {
    const scores = MISSIONS.map((m) => judge(m.id, clone(`${m.id}/ok`)).score);
    expect(new Set(scores).size).toBeGreaterThanOrEqual(4);
    for (const s of scores) {
      expect(s).toBeGreaterThan(40);
      expect(s).toBeLessThan(80);
    }
  });

  it('meta-chave aberta vira bloqueador com o número ao vivo (F1 ok: sem cache)', () => {
    const goals = evaluateMissionGoals('url-shortener', clone('url-shortener/ok'), 'pt-BR')!;
    expect(goals.keyOpenIds).toEqual(['cache']);
    const item = goals.blockers.find((b) => b.title.startsWith('Meta-chave aberta'))!;
    expect(item.severity).toBe('blocker');
    expect(item.explanation).toMatch(/Agora: .*\d/);
  });

  it('achado BOTTLENECK na carga da missão vira bloqueador; sem gargalo, não', () => {
    const g = clone('url-shortener/great');
    g.nodes = g.nodes.map((n) => (n.type === 'app_server' ? { ...n, replicas: 1 } : n));
    const goals = evaluateMissionGoals('url-shortener', g, 'en')!;
    expect(goals.codes).toContain('BOTTLENECK');
    expect(goals.blockers.some((b) => b.title.startsWith('Over capacity at the mission load'))).toBe(true);
    expect(evaluateMissionGoals('url-shortener', clone('url-shortener/great'), 'en')!.codes).not.toContain('BOTTLENECK');
  });

  it('meta comum aberta segura a nota abaixo de PASS; objetivo aberto segura em PARTIAL no máximo', () => {
    const ok = judge('rate-limiter', clone('rate-limiter/ok'));
    expect(ok.report.goals!.openStepIds.length).toBeGreaterThan(0);
    expect(ok.score).toBeLessThanOrEqual(OPEN_STEP_CEILING);
    const feed = judge('news-feed', clone('news-feed/ok'));
    expect(feed.report.goals!.objectiveDone).toBe(false);
    expect(feed.score).toBeLessThanOrEqual(OPEN_OBJECTIVE_CEILING);
  });

  it('desenho sem setas ou com setas invertidas nunca passa de FAIL', () => {
    for (const m of MISSIONS) {
      const none = clone(`${m.id}/great`);
      none.edges = [];
      const reversed = clone(`${m.id}/great`);
      reversed.edges = reversed.edges.map((e) => ({ ...e, id: `${e.id}-r`, from: e.to, to: e.from }));
      expect(judge(m.id, none).verdict, `${m.id} sem setas`).toBe('FAIL');
      expect(judge(m.id, reversed).verdict, `${m.id} invertido`).toBe('FAIL');
    }
  });

  it('tipo de cartão faltando vira major numa missão (as metas decidem), e continua bloqueador fora delas', () => {
    const d1 = judge('delivery-app', clone('delivery-app/ok'));
    const missing = [...d1.report.blockers, ...d1.report.majors].filter((i) => i.title.startsWith('Falta '));
    expect(missing.length).toBeGreaterThan(0);
    expect(missing.every((i) => i.severity === 'major')).toBe(true);
    const zoom = evaluateStructuralRubric({ problem: getProblem('zoom-conference')!, graph: { nodes: [], edges: [] }, locale: 'en' });
    expect(zoom.goals).toBeNull();
    expect(zoom.blockers.some((b) => b.title.startsWith('Missing '))).toBe(true);
  });
});

describe('D1 justo: cobrar uma vez só é meta-chave (AD-134)', { timeout: 20_000 }, () => {
  /** The audit's case 21: payment Worker without its ledger arrow and without a dead-letter queue. */
  function noLedger(): ArchitectureGraph {
    const g = clone('delivery-app/great');
    g.nodes = g.nodes.map((n) => (n.id === 'pay-worker' ? { ...n, config: { ...(n.config as object), dlq: false } as never } : n));
    g.edges = g.edges.filter((e) => e.id !== 'pay-worker-ledger');
    return g;
  }

  it('a ficha da D1 marca pay-once como meta-chave', () => {
    expect(getMission('delivery-app')!.steps.find((s) => s.id === 'pay-once')?.key).toBe(true);
  });

  it('pagamento sem ledger e sem DLQ: bloqueador, FAIL e nota até 69', () => {
    const r = judge('delivery-app', noLedger());
    expect(r.report.goals!.keyOpenIds).toContain('pay-once');
    expect(r.report.codes).toContain('GOAL_KEY_OPEN:pay-once');
    expect(r.verdict).toBe('FAIL');
    expect(r.score).toBeLessThanOrEqual(GOAL_BLOCKER_CEILING);
  });

  it('com ledger e DLQ (ótimo da D1) a meta fecha: 100/PASS, sem bloqueador de meta', () => {
    const r = judge('delivery-app', clone('delivery-app/great'));
    expect(r.report.goals!.keyOpenIds).toEqual([]);
    expect(r.report.codes).not.toContain('GOAL_KEY_OPEN:pay-once');
    expect(r.verdict).toBe('PASS');
    expect(r.score).toBe(100);
  });

  it('teto 69 só com bloqueador de meta; meta comum aberta segue no teto 79', () => {
    const base = evaluateMissionGoals('delivery-app', clone('delivery-app/great'), 'pt-BR')!;
    expect(goalCeiling(base)).toBe(100);
    expect(goalCeiling({ ...base, openStepIds: ['assign'] })).toBe(OPEN_STEP_CEILING);
    expect(goalCeiling({ ...base, openStepIds: ['pay-once'], keyOpenIds: ['pay-once'] })).toBe(GOAL_BLOCKER_CEILING);
    expect(goalCeiling({ ...base, bottleneckIds: ['db'] })).toBe(GOAL_BLOCKER_CEILING);
  });
});
