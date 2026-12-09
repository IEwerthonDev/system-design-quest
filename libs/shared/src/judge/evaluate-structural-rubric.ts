import { normalizeGraph } from '../schema/normalize-graph';
import type { ArchitectureFinding, ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import type { FeedbackItem } from '../schema/judge';
import type {
  Locale,
  Problem,
  StructuralAntiPattern,
  StructuralConfigRule,
  StructuralDepth,
  StructuralPathRule,
} from '../schema/problem';
import type { ComponentType } from '../schema/component-types';
import { checkPredicate } from '../missions/evaluate-mission';
import { getMission } from '../missions/fichas';
import type { MissionWorkload, Predicate } from '../missions/types';
import { isCoreRealismProblem } from '../problems/structural-depth';
import { componentDisplayName } from '../catalog/component-catalog';
import { evaluateCostBudget, type CostBudgetReport } from './evaluate-cost-budget';
import { analyzePaths } from '../simulation/analyze-topology';
import { evaluateMissionGoals, scoreWithGoals, type MissionGoalsReport } from './mission-goals';

export interface StructuralReport {
  problemId: string;
  depth: StructuralDepth;
  scoreHint: number;
  /** scoreHint before the cost-cap penalty, for the combined score (C5). */
  scoreBeforeBudget: number;
  blockers: FeedbackItem[];
  majors: FeedbackItem[];
  strengths: FeedbackItem[];
  scaleChecklistLines: string[];
  codes: string[];
  /** Cost cap at the reference workload (AD-051); null when the quest has none. */
  budget: CostBudgetReport | null;
  /** Mission goals inside the score (AD-129); null outside the v2 missions. */
  goals: MissionGoalsReport | null;
  /** Type-checklist score alone (components, anti-patterns, config rules), before the goals. */
  checklistScore: number;
}

export interface EvaluateStructuralRubricInput {
  problem: Problem;
  graph: ArchitectureGraph;
  locale: Locale;
}

function resolveDepth(problem: Problem): StructuralDepth {
  if (problem.rubric.structuralDepth === 'deep' || isCoreRealismProblem(problem.id)) {
    return 'deep';
  }
  return 'baseline';
}

function presentTypes(graph: ArchitectureGraph): Set<string> {
  return new Set(graph.nodes.map((n) => n.type));
}

function missingComponentMessage(type: string, locale: Locale, severity: 'blocker' | 'major' = 'blocker'): FeedbackItem {
  const name = componentDisplayName(type);
  if (locale === 'en') {
    return {
      title: `Missing ${name}`,
      explanation: `This problem expects a ${name} component in the architecture.`,
      howToImprove: `Add a ${name} component and connect it on the request path.`,
      whyItMatters: 'Must-have components are part of the Baseline structural gate for this problem.',
      severity,
      relatedComponents: [type],
    };
  }
  return {
    title: `Falta ${name}`,
    explanation: `Este problema espera um componente ${name} na arquitetura.`,
    howToImprove: `Adicione um componente ${name} e conecte-o no caminho da requisição.`,
    whyItMatters: 'Componentes obrigatórios fazem parte do gate estrutural Baseline deste problema.',
    severity,
    relatedComponents: [type],
  };
}

function pathFindingItem(f: ArchitectureFinding, locale: Locale): FeedbackItem {
  const en = locale === 'en';
  if (f.code === 'NO_SINK') {
    return {
      title: en ? 'The client reaches no storage' : 'O cliente não chega a nenhum armazenamento',
      explanation: en ? f.reasonEn : f.reasonPt,
      howToImprove: en
        ? 'Draw the arrows in the direction of the request: Client → entry → service → database or cache.'
        : 'Desenhe as setas no sentido da requisição: Cliente → entrada → serviço → banco ou cache.',
      whyItMatters: en
        ? 'Without a path to the data, every request fails: the pieces are on the canvas but nothing flows.'
        : 'Sem caminho até os dados, toda requisição falha: as peças estão no canvas, mas nada flui.',
      severity: 'blocker',
      relatedComponents: f.nodeIds,
    };
  }
  if (f.code === 'WRITE_TO_READ_REPLICA') {
    return {
      title: en ? 'Writes sent to a read-only replica' : 'Escrita mandada para réplica só de leitura',
      explanation: en ? f.reasonEn : f.reasonPt,
      howToImprove: en
        ? 'Connect the service to a primary (role primary, read_write) and keep the replica for reads only.'
        : 'Ligue o serviço a um primário (papel primário, leitura e escrita) e deixe a réplica só para leitura.',
      whyItMatters: en
        ? 'A replica copies the primary; it cannot accept writes. Every new link would be lost.'
        : 'Réplica copia o primário e não aceita escrita. Todo link novo se perderia.',
      severity: 'blocker',
      relatedComponents: f.nodeIds,
    };
  }
  return {
    title: en ? 'Pieces no client reaches' : 'Peças que nenhum cliente alcança',
    explanation: en ? f.reasonEn : f.reasonPt,
    howToImprove: en
      ? 'Connect them on a request path, or remove them: a node with no traffic only adds cost.'
      : 'Ligue-as num caminho da requisição ou tire-as: nó sem tráfego só soma custo.',
    whyItMatters: en
      ? 'The judge follows the arrows; a piece off every path does no work in this design.'
      : 'O juiz segue as setas; peça fora de todo caminho não trabalha neste desenho.',
    severity: 'major',
    relatedComponents: f.nodeIds,
  };
}

function presentComponentStrength(type: string, locale: Locale): FeedbackItem {
  const name = componentDisplayName(type);
  if (locale === 'en') {
    return {
      title: `Includes ${name}`,
      explanation: `The graph includes the expected ${name} component.`,
      howToImprove: 'Keep this component on the critical path as you refine scale.',
      whyItMatters: 'Expected components are Baseline must-haves for this problem.',
      relatedComponents: [type],
    };
  }
  return {
    title: `Inclui ${name}`,
    explanation: `O grafo inclui o componente esperado ${name}.`,
    howToImprove: 'Mantenha este componente no caminho crítico ao refinar escala.',
    whyItMatters: 'Componentes esperados são must-haves Baseline deste problema.',
    relatedComponents: [type],
  };
}

function feedbackFromMessageKey(
  messageKey: string,
  severity: 'blocker' | 'major',
  related: string[],
  locale: Locale,
): FeedbackItem {
  const title =
    locale === 'en'
      ? messageKey.replace(/\./g, ' · ').replace(/_/g, ' ')
      : messageKey.replace(/\./g, ' · ').replace(/_/g, ' ');
  if (locale === 'en') {
    return {
      title,
      explanation: `Structural rule "${messageKey}" was triggered for this problem.`,
      howToImprove: 'Adjust components or scale-critical configs to satisfy the Deep rubric.',
      whyItMatters: 'Deep anti-patterns and config rules catch designs that look complete but fail at problem scale.',
      severity,
      relatedComponents: related,
    };
  }
  return {
    title,
    explanation: `A regra estrutural "${messageKey}" foi acionada para este problema.`,
    howToImprove: 'Ajuste componentes ou configs críticas de escala para satisfazer a rubrica Deep.',
    whyItMatters: 'Anti-padrões e regras de config Deep pegam designs que parecem completos mas falham na escala do problema.',
    severity,
    relatedComponents: related,
  };
}

const typeList = (set: string | readonly string[]): ComponentType[] => (typeof set === 'string' ? [set] : [...set]) as ComponentType[];

/** Neutral load for path rules outside a mission; `flow` rules need the mission's named flows. */
const NEUTRAL_LOAD: MissionWorkload = { totalRps: 1000, readRatio: 50 };

/**
 * When a path rule applies (AD-130): a required path needs its `from` (and `through`) on the drawing — a
 * missing `to` means the path does not hold; a forbidden path needs both ends.
 */
function pathApplies(rule: StructuralPathRule, types: Set<string>, required: boolean): boolean {
  const has = (set: string | readonly string[]) => typeList(set).some((t) => types.has(t));
  return has(rule.from) && (required || has(rule.to)) && (rule.through == null || has(rule.through));
}

/** The path as a mission predicate (`reach`, or `via` when it names a node to go through). */
export function pathHolds(rule: StructuralPathRule, graph: ArchitectureGraph, workload: MissionWorkload): boolean {
  const from = typeList(rule.from);
  const to = typeList(rule.to);
  const predicate: Predicate = rule.direct
    ? { kind: 'edge', from, to }
    : rule.through
    ? { kind: 'via', from, to, through: typeList(rule.through), ...(rule.flow ? { flow: rule.flow } : {}) }
    : { kind: 'reach', from, to, ...(rule.flow ? { flow: rule.flow } : {}) };
  return checkPredicate(workload, graph, predicate).ok;
}

function antiPatternFires(
  pattern: StructuralAntiPattern,
  types: Set<string>,
  graphNonEmpty: boolean,
  graph: ArchitectureGraph,
  workload: MissionWorkload,
): boolean {
  if (pattern.unlessAnyOf?.some((t) => types.has(t))) {
    return false;
  }

  if (pattern.requiredPath) {
    return pathApplies(pattern.requiredPath, types, true) && !pathHolds(pattern.requiredPath, graph, workload);
  }
  if (pattern.forbiddenPath) {
    return pathApplies(pattern.forbiddenPath, types, false) && pathHolds(pattern.forbiddenPath, graph, workload);
  }

  if (pattern.forbiddenType && types.has(pattern.forbiddenType)) {
    return true;
  }

  if (pattern.requiredAnyOf && pattern.requiredAnyOf.length > 0) {
    if (!graphNonEmpty) {
      return false;
    }
    return !pattern.requiredAnyOf.some((t) => types.has(t));
  }

  return false;
}

function relatedForAntiPattern(pattern: StructuralAntiPattern): string[] {
  const path = pattern.requiredPath ?? pattern.forbiddenPath;
  if (path) {
    return [...new Set([...typeList(path.from), ...(path.through ? typeList(path.through) : []), ...typeList(path.to)])];
  }
  if (pattern.forbiddenType) {
    return [pattern.forbiddenType];
  }
  return pattern.requiredAnyOf ?? [];
}

function evaluateAntiPatterns(
  patterns: StructuralAntiPattern[] | undefined,
  types: Set<string>,
  graphNonEmpty: boolean,
  locale: Locale,
  graph: ArchitectureGraph,
  workload: MissionWorkload,
): { items: FeedbackItem[]; codes: string[] } {
  const items: FeedbackItem[] = [];
  const codes: string[] = [];
  if (!patterns) {
    return { items, codes };
  }

  for (const pattern of patterns) {
    if (!antiPatternFires(pattern, types, graphNonEmpty, graph, workload)) {
      continue;
    }
    codes.push(pattern.code);
    items.push(
      feedbackFromMessageKey(pattern.messageKey, pattern.severity, relatedForAntiPattern(pattern), locale),
    );
  }
  return { items, codes };
}

function nodesOfType(graph: ArchitectureGraph, componentType: string | readonly string[]): ComponentNode[] {
  const set = new Set(typeList(componentType));
  return graph.nodes.filter((n) => set.has(n.type));
}

function configRuleViolated(rule: StructuralConfigRule, node: ComponentNode): boolean {
  const config = node.config;
  if (!config) {
    return false;
  }

  if (rule.minHitRate != null) {
    if (config.kind === 'cache' || config.kind === 'cdn') {
      if (config.hitRate < rule.minHitRate) {
        return true;
      }
    }
  }

  if (rule.minShardCount != null) {
    if (config.kind === 'sql_db' || config.kind === 'nosql_db' || config.kind === 'search') {
      if (config.shardCount < rule.minShardCount) {
        return true;
      }
    }
  }

  if (rule.minTtlSeconds != null && config.kind === 'cdn') {
    if (config.ttlSeconds < rule.minTtlSeconds) {
      return true;
    }
  }

  if (rule.minPartitionCount != null) {
    if (config.kind === 'mq' || config.kind === 'kafka') {
      if (config.partitionCount < rule.minPartitionCount) {
        return true;
      }
    }
  }

  if (rule.minFanOutLimit != null && config.kind === 'ws') {
    if (config.fanOutLimit < rule.minFanOutLimit) {
      return true;
    }
  }

  if (rule.requireMqDurability != null) {
    if (config.kind === 'mq' || config.kind === 'kafka') {
      if (config.durability !== rule.requireMqDurability) {
        return true;
      }
    }
  }

  return false;
}

function evaluateConfigRules(
  rules: StructuralConfigRule[] | undefined,
  graph: ArchitectureGraph,
  locale: Locale,
): { items: FeedbackItem[]; codes: string[] } {
  const items: FeedbackItem[] = [];
  const codes: string[] = [];
  if (!rules) {
    return { items, codes };
  }

  for (const rule of rules) {
    const nodes = nodesOfType(graph, rule.componentType);
    const violated = nodes.some((n) => configRuleViolated(rule, n));
    if (!violated) {
      continue;
    }
    codes.push(rule.code);
    items.push(
      feedbackFromMessageKey(rule.messageKey, rule.severity, typeList(rule.componentType), locale),
    );
  }
  return { items, codes };
}

function deriveScaleChecklist(problem: Problem, locale: Locale): string[] {
  const explicit = problem.rubric.scaleChecklist?.[locale];
  if (explicit && explicit.length > 0) {
    return [...explicit];
  }

  const lines: string[] = [];
  const m = problem.metrics;

  if (locale === 'en') {
    if (m.readRps != null || m.writeRps != null || m.rps != null) {
      const rps = m.rps ?? Math.max(m.readRps ?? 0, m.writeRps ?? 0);
      lines.push(`Plan capacity for ~${rps.toLocaleString('en-US')} RPS (read/write split as relevant).`);
    }
    if (m.storageGb != null) {
      lines.push(`Account for ~${m.storageGb.toLocaleString('en-US')} GB storage growth and access patterns.`);
    }
    if (m.dau != null) {
      lines.push(`Design for ~${m.dau.toLocaleString('en-US')} DAU fan-out and connection/session load.`);
    }
    if (m.readWriteRatio) {
      lines.push(`Respect the read/write ratio (${m.readWriteRatio}) in caching and write path design.`);
    }
  } else {
    if (m.readRps != null || m.writeRps != null || m.rps != null) {
      const rps = m.rps ?? Math.max(m.readRps ?? 0, m.writeRps ?? 0);
      lines.push(`Planeje capacidade para ~${rps.toLocaleString('pt-BR')} RPS (separando leitura/escrita quando fizer sentido).`);
    }
    if (m.storageGb != null) {
      lines.push(`Considere ~${m.storageGb.toLocaleString('pt-BR')} GB de armazenamento e padrões de acesso.`);
    }
    if (m.dau != null) {
      lines.push(`Projete para ~${m.dau.toLocaleString('pt-BR')} DAU (fan-out e carga de sessão/conexão).`);
    }
    if (m.readWriteRatio) {
      lines.push(`Respeite a razão leitura/escrita (${m.readWriteRatio}) no cache e no caminho de escrita.`);
    }
  }

  if (lines.length === 0) {
    lines.push(
      locale === 'en'
        ? 'Call out at least one scale dimension (QPS, storage, or fan-out) for this problem.'
        : 'Cite pelo menos uma dimensão de escala (QPS, storage ou fan-out) para este problema.',
    );
  }

  const minLines =
    resolveDepth(problem) === 'deep' && problem.difficulty === 'hard' ? 2 : 1;
  while (lines.length < minLines) {
    lines.push(
      locale === 'en'
        ? "Discuss consistency, durability, or coordination trade-offs at this problem's scale."
        : 'Discuta trade-offs de consistência, durabilidade ou coordenação na escala deste problema.',
    );
  }

  return lines;
}

function scoreFromCoverage(
  presentCount: number,
  expectedCount: number,
  blockerCount: number,
  majorCount: number,
): number {
  if (expectedCount === 0) {
    return blockerCount > 0 ? 40 : majorCount > 0 ? 60 : 80;
  }
  const ratio = presentCount / expectedCount;
  let base = Math.round(ratio * 100);
  if (blockerCount > 0) {
    return Math.min(base, 55);
  }
  if (majorCount > 0) {
    base = Math.min(base, 75);
    return Math.max(55, base - majorCount * 5);
  }
  return Math.max(70, Math.min(100, base));
}

/**
 * Deterministic structural evaluation bound to a problem (Approach A / AD-027).
 * Baseline: must-have components + scale checklist.
 * Deep: anti-patterns + config adequacy rules.
 */
export function evaluateStructuralRubric(input: EvaluateStructuralRubricInput): StructuralReport {
  const graph = normalizeGraph(input.graph);
  const locale = input.locale;
  const problem = input.problem;
  const depth = resolveDepth(problem);
  const types = presentTypes(graph);
  const expected = problem.rubric.expectedComponents;
  const graphNonEmpty = graph.nodes.length > 0;
  // AD-129: on a v2 mission the goals (graph + engine) decide; the type checklist becomes the smaller part,
  // so a missing card type is a major there, never a blocker by itself.
  const goals = evaluateMissionGoals(problem.id, graph, locale);
  let missingCount = 0;

  const blockers: FeedbackItem[] = [];
  const majors: FeedbackItem[] = [];
  const strengths: FeedbackItem[] = [];
  const codes: string[] = [];

  let presentCount = 0;
  for (const entry of expected) {
    const options = entry.split('|');
    const found = options.find((option) => types.has(option));
    if (found) {
      presentCount += 1;
      strengths.push(presentComponentStrength(found, locale));
    } else {
      missingCount += 1;
      if (goals) majors.push(missingComponentMessage(options[0]!, locale, 'major'));
      else blockers.push(missingComponentMessage(options[0]!, locale));
      if (!codes.includes('missing_component')) {
        codes.push('missing_component');
      }
    }
  }

  if (depth === 'deep') {
    const workload = getMission(problem.id)?.workload ?? NEUTRAL_LOAD;
    const anti = evaluateAntiPatterns(problem.rubric.antiPatterns, types, graphNonEmpty, locale, graph, workload);
    for (const item of anti.items) {
      if (item.severity === 'blocker') {
        blockers.push(item);
      } else {
        majors.push(item);
      }
    }
    for (const code of anti.codes) {
      if (!codes.includes(code)) {
        codes.push(code);
      }
    }

    const config = evaluateConfigRules(problem.rubric.configRules, graph, locale);
    for (const item of config.items) {
      if (item.severity === 'blocker') {
        blockers.push(item);
      } else {
        majors.push(item);
      }
    }
    for (const code of config.codes) {
      if (!codes.includes(code)) {
        codes.push(code);
      }
    }
  }

  // AD-130: arrows decide — a client that reaches no storage is a blocker, a node nobody reaches a major.
  for (const f of analyzePaths(graph)) {
    const item = pathFindingItem(f, locale);
    if (f.severity === 'blocker') blockers.push(item);
    else majors.push(item);
    if (!codes.includes(f.code)) codes.push(f.code);
  }

  const checklistBlockers = blockers.length + (goals ? missingCount : 0);
  const majorsBeforeBudget = majors.length - (goals ? missingCount : 0);
  const budget = evaluateCostBudget(problem, graph, locale);
  if (budget) {
    budget.issues.forEach((item, i) => {
      if (item.severity === 'blocker') blockers.push(item);
      else majors.push(item);
      const code = budget.codes[i]!;
      if (!codes.includes(code)) codes.push(code);
    });
  }

  const scaleChecklistLines = deriveScaleChecklist(problem, locale);
  const checklistScore = scoreFromCoverage(
    presentCount,
    expected.length,
    goals ? checklistBlockers : blockers.length,
    majorsBeforeBudget,
  );
  if (goals) {
    blockers.push(...goals.blockers);
    majors.push(...goals.majors);
    for (const code of goals.codes) if (!codes.includes(code)) codes.push(code);
  }
  const baseScore = goals ? scoreWithGoals(checklistScore, goals) : checklistScore;
  const scoreBeforeBudget = Math.max(0, Math.min(100, baseScore));
  const scoreHint = Math.max(0, scoreBeforeBudget - (budget?.penalty ?? 0));

  return {
    problemId: problem.id,
    depth,
    scoreHint,
    scoreBeforeBudget,
    blockers,
    majors,
    strengths,
    scaleChecklistLines,
    codes,
    budget,
    goals,
    checklistScore,
  };
}
