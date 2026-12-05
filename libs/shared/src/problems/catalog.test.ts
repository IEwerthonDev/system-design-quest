import { evaluateStructuralRubric } from '../judge/evaluate-structural-rubric';
import { MISSIONS } from '../missions/fichas';
import { normalizeGraph } from '../schema/normalize-graph';
import { COMPONENT_PROFILES } from '../simulation/component-profiles';
import { ARCHIVED_PROBLEM_IDS, V2_MISSION_IDS, isArchivedProblemId } from './archive';
import {
  countByDifficulty,
  filterProblems,
  getProblem,
  getRecommendedProblems,
  listArchivedProblems,
  listProblems,
  listProblemsByDifficulty,
} from './index';
import { CORE_REALISM_IDS } from './structural-depth';

const REAL_BRANDS =
  /\b(Stripe|Uber|Bit\.ly|Bitly|Pastebin|Twitter|Meta|Amazon|AWS|WhatsApp|Google|Instagram|Yelp|Booking\.com|YouTube|TikTok|Netflix|Ticketmaster|Zoom|DoorDash|iFood|LinkedIn|S3|Facebook|Slack|Dropbox|Airbnb)\b/;

function assertProblemShape(problem: ReturnType<typeof getProblem>): void {
  expect(problem).toBeDefined();
  if (!problem) return;
  expect(problem.company.length).toBeGreaterThan(1);
  expect(problem.title.length).toBeGreaterThan(3);
  expect(problem.description.length).toBeGreaterThan(50);
  expect(problem.constraints.length).toBeGreaterThanOrEqual(3);
  expect(problem.tags.length).toBeGreaterThanOrEqual(2);
  expect(problem.suggestedRequirements.functional.length).toBeGreaterThanOrEqual(3);
  expect(problem.suggestedRequirements.nonFunctional.length).toBeGreaterThanOrEqual(2);
  expect(problem.estimatedMinutes.study).toBeGreaterThan(0);
  expect(problem.estimatedMinutes.speedrun).toBeGreaterThan(0);
  expect(problem.rubric.expectedComponents.length).toBeGreaterThanOrEqual(1);
  expect(problem.rubric.criticalPatterns.length).toBeGreaterThanOrEqual(2);
  expect(problem.rubric.commonMistakes.length).toBeGreaterThanOrEqual(2);
}

describe('catálogo v2: cinco missões (M-07)', () => {
  it('listProblems devolve as 5 missões na ordem da trilha F1 → F2 → M1 → M2 → D1', () => {
    expect(listProblems().map((p) => p.id)).toEqual([...V2_MISSION_IDS]);
  });

  it('2 fáceis, 2 médias, 1 difícil', () => {
    expect(countByDifficulty()).toEqual({ easy: 2, medium: 2, hard: 1 });
    expect(listProblemsByDifficulty('easy').map((p) => p.id)).toEqual(['url-shortener', 'rate-limiter']);
    expect(listProblemsByDifficulty('medium').map((p) => p.id)).toEqual(['chat-system', 'news-feed']);
    expect(listProblemsByDifficulty('hard').map((p) => p.id)).toEqual(['delivery-app']);
  });

  it('cada problema do catálogo é a ProblemDefinition da ficha, com o tipo real como título', () => {
    for (const mission of MISSIONS) {
      const problem = getProblem(mission.id)!;
      expect(problem.title).toBe(mission.kind['pt-BR']);
      expect(problem.copy.en.title).toBe(mission.kind.en);
      expect(problem.rubric).toBe(mission.problem.rubric);
    }
  });

  it('só o encurtador é tutorial', () => {
    const tutorials = listProblems().filter((p) => p.isTutorial);
    expect(tutorials.map((p) => p.id)).toEqual(['url-shortener']);
  });

  it('todo problema tem briefing, sugestões e rubrica completos', () => {
    for (const problem of listProblems()) assertProblemShape(problem);
  });

  it('company é um cliente fictício: nenhuma marca real no cliente, título, pedido ou restrições, nos dois idiomas', () => {
    for (const problem of listProblems()) {
      for (const copy of [problem, problem.copy.en, problem.copy['pt-BR']]) {
        const visible = [copy.company ?? '', copy.title, copy.description, ...copy.constraints].join(' ');
        expect(visible, problem.id).not.toMatch(REAL_BRANDS);
      }
    }
  });

  it('filtros e recomendados olham só o catálogo', () => {
    expect(filterProblems({ difficulty: 'easy' }).every((p) => p.difficulty === 'easy')).toBe(true);
    expect(filterProblems({ tag: 'cache' }).map((p) => p.id)).toContain('url-shortener');
    expect(getRecommendedProblems().map((p) => p.id)).toEqual([...V2_MISSION_IDS]);
  });

  it('getProblem devolve undefined para id desconhecido', () => {
    expect(getProblem('does-not-exist')).toBeUndefined();
  });

  it('rubricas estruturais das 5 só usam tipos de componente que existem no Grimório', () => {
    const known = new Set(Object.keys(COMPONENT_PROFILES));
    for (const problem of listProblems()) {
      const r = problem.rubric;
      const types = [
        ...r.expectedComponents.flatMap((e) => e.split('|')),
        ...(r.antiPatterns ?? []).flatMap((a) => [...(a.requiredAnyOf ?? []), ...(a.unlessAnyOf ?? []), ...(a.forbiddenType ? [a.forbiddenType] : [])]),
        ...(r.configRules ?? []).map((c) => c.componentType),
      ];
      expect(types.filter((t) => !known.has(t)), problem.id).toEqual([]);
    }
    const empty = normalizeGraph({ nodes: [], edges: [] });
    for (const problem of listProblems()) {
      const report = evaluateStructuralRubric({ problem, graph: empty, locale: 'en' });
      expect(report.blockers.length).toBeGreaterThanOrEqual(1);
      expect(report.scaleChecklistLines.length).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('Arquivo: as 23 missões antigas (M-07)', () => {
  it('listArchivedProblems devolve as 23, nenhuma no catálogo', () => {
    const archived = listArchivedProblems().map((p) => p.id);
    expect(archived).toHaveLength(23);
    expect(new Set(archived)).toEqual(new Set(ARCHIVED_PROBLEM_IDS));
    const catalog = new Set(listProblems().map((p) => p.id));
    expect(archived.some((id) => catalog.has(id))).toBe(false);
  });

  it('getProblem continua achando cada arquivada para leitura e replay', () => {
    for (const id of ARCHIVED_PROBLEM_IDS) {
      const problem = getProblem(id);
      expect(problem, id).toBeDefined();
      expect(isArchivedProblemId(problem!.id)).toBe(true);
      expect(problem!.copy.en.title.length).toBeGreaterThan(0);
    }
  });

  it('as arquivadas mantêm a rubrica antiga, e os ids do Core Realism seguem existindo', () => {
    expect(getProblem('pastebin')!.costBudget).toBeDefined();
    expect(getProblem('ticketmaster')!.costBudget!.enforcement).toBe('hard');
    for (const id of CORE_REALISM_IDS) expect(getProblem(id), id).toBeDefined();
  });
});

describe('tetos de custo das 5 (M-08)', () => {
  it('o teto de cada missão com teto fica em ≈1,25× o custo do desenho ótimo na carga da missão', async () => {
    const { getMission, MISSION_FIXTURES } = await import('../missions/fichas');
    const { evaluateCostBudget } = await import('../judge/evaluate-cost-budget');
    for (const problem of listProblems().filter((p) => p.costBudget)) {
      const great = getMission(problem.id)!.references.find((r) => r.level === 'great')!;
      const report = evaluateCostBudget(problem, MISSION_FIXTURES[great.graphFixture]!, 'pt-BR')!;
      expect(report.issues, problem.id).toEqual([]);
      const ratio = problem.costBudget!.monthlyUsd / report.costUsd;
      expect(ratio, problem.id).toBeGreaterThanOrEqual(1.2);
      expect(ratio, problem.id).toBeLessThanOrEqual(1.3);
      expect(problem.costBudget!.enforcement).toBe('soft');
    }
  });
});
