import type { ArchitectureGraph, SimulationSettings } from '../schema/architecture-graph';
import type { FeedbackItem } from '../schema/judge';
import type { CostBudget, Locale, Problem } from '../schema/problem';
import { normalizeGraph, trafficTierForRps } from '../schema/normalize-graph';
import { evaluateSimulation } from '../simulation/evaluate-simulation';
import { findHeadroom } from '../simulation/headroom';

export type CostBudgetStatus = 'under' | 'near' | 'over';

export interface CostBudgetReport {
  costUsd: number;
  capUsd: number;
  /** cost / cap */
  ratio: number;
  /** max(0, ratio − 1) × 100, one decimal */
  overPct: number;
  capacityOk: boolean | null;
  headroomFactor: number | null;
  bottleneckLabel: string | null;
  status: CostBudgetStatus;
  enforcement: CostBudget['enforcement'];
  /** Soft caps only: min(maxPenalty ?? 20, ceil(overPct / 2)) */
  penalty: number;
  /** First issue: blocker (hard over / capacity) · major (soft over) · null */
  issue: FeedbackItem | null;
  issues: FeedbackItem[];
  codes: Array<'COST_OVER_BUDGET' | 'BUDGET_CAPACITY'>;
  workload: CostBudget['workload'];
}

export const BUDGET_NEAR_RATIO = 0.85;
export const BUDGET_MAX_PENALTY = 20;

/** "$89.000" / "$89,000"; with `compact`, tens of thousands and up shorten to "$89 mil" / "$89k" and "$1,2 mi" / "$1.2M". */
export function formatUsd(value: number, locale: Locale, options: { compact?: boolean } = {}): string {
  const tag = locale === 'en' ? 'en-US' : 'pt-BR';
  if (options.compact && Math.abs(value) >= 1_000_000) {
    const m = new Intl.NumberFormat(tag, { maximumFractionDigits: 1 }).format(Math.round(value / 100_000) / 10);
    return locale === 'en' ? `$${m}M` : `$${m} mi`;
  }
  if (options.compact && Math.abs(value) >= 10_000) {
    const k = new Intl.NumberFormat(tag, { maximumFractionDigits: 0 }).format(Math.round(value / 1000));
    return locale === 'en' ? `$${k}k` : `$${k} mil`;
  }
  const n = new Intl.NumberFormat(tag, { maximumFractionDigits: 0 }).format(Math.round(value));
  return `$${n}`;
}

function formatRps(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: 0 }).format(
    Math.round(value),
  );
}

/** The graph as it runs at the budget's workload. The player's simulation settings are ignored. */
export function withBudgetWorkload(graph: ArchitectureGraph, workload: CostBudget['workload']): ArchitectureGraph {
  const rps = workload.readRps + workload.writeRps;
  const simulation: SimulationSettings = {
    running: false,
    speed: 1,
    traffic: trafficTierForRps(rps),
    readRatio: rps > 0 ? Math.round((100 * workload.readRps) / rps) : 100,
    rps,
    readRps: workload.readRps,
    writeRps: workload.writeRps,
    growthFactor: 1,
    ...(workload.excessShare ? { excessShare: workload.excessShare } : {}),
    ...(workload.fanOut?.length ? { fanOut: workload.fanOut } : {}),
    ...(workload.flows?.length ? { flows: workload.flows } : {}),
    ...(workload.concurrentUsers ? { concurrentUsers: workload.concurrentUsers } : {}),
  };
  return { nodes: graph.nodes, edges: graph.edges, simulation };
}

function overIssue(report: Omit<CostBudgetReport, 'issue' | 'issues' | 'codes'>, locale: Locale): FeedbackItem {
  const cost = formatUsd(report.costUsd, locale);
  const cap = formatUsd(report.capUsd, locale);
  const rps = formatRps(report.workload.readRps + report.workload.writeRps, locale);
  const hard = report.enforcement === 'hard';
  if (locale === 'en') {
    return {
      title: `Over the cost cap: ${cost} of ${cap}/month`,
      explanation: `At the quest's reference load (${rps} RPS) the design costs ${cost} a month, ${report.overPct}% above the ${cap} cap.`,
      howToImprove:
        'Cut what does not carry load: extra replicas on idle nodes, a second gateway, oversized shards. A cache in front of the database is often cheaper than more database replicas.',
      whyItMatters: hard
        ? 'This quest has a hard cap: a design over it does not pass.'
        : `This quest has a soft cap: the score loses ${report.penalty} points.`,
      severity: hard ? 'blocker' : 'major',
    };
  }
  return {
    title: `Acima do teto de custo: ${cost} de ${cap}/mês`,
    explanation: `Na carga de referência da missão (${rps} RPS) o desenho custa ${cost} por mês, ${String(report.overPct).replace('.', ',')}% acima do teto de ${cap}.`,
    howToImprove:
      'Corte o que não carrega carga: réplicas sobrando em nó ocioso, um segundo gateway, shards demais. Um cache na frente do banco costuma sair mais barato que mais réplicas do banco.',
    whyItMatters: hard
      ? 'Esta missão tem teto rígido: acima dele o desenho não passa.'
      : `Esta missão tem teto flexível: a nota perde ${report.penalty} pontos.`,
    severity: hard ? 'blocker' : 'major',
  };
}

function capacityIssue(report: Omit<CostBudgetReport, 'issue' | 'issues' | 'codes'>, locale: Locale): FeedbackItem {
  const rps = formatRps(report.workload.readRps + report.workload.writeRps, locale);
  const node = report.bottleneckLabel ?? (locale === 'en' ? 'a component' : 'um componente');
  if (locale === 'en') {
    return {
      title: `Does not hold the reference load: ${node} saturates`,
      explanation: `The cost cap is checked at ${rps} RPS, and at that load ${node} is over capacity. A cheap design that does not hold the load does not count.`,
      howToImprove: `Give ${node} more capacity (replicas, a cache in front of it) and check the cost again.`,
      whyItMatters: 'Staying under budget only matters if the system serves the traffic.',
      severity: 'blocker',
      relatedComponents: report.bottleneckLabel ? [report.bottleneckLabel] : [],
    };
  }
  return {
    title: `Não aguenta a carga de referência: ${node} satura`,
    explanation: `O teto de custo é avaliado a ${rps} RPS, e nessa carga ${node} passa da capacidade. Desenho barato que não aguenta a carga não conta.`,
    howToImprove: `Dê mais capacidade a ${node} (réplicas, um cache na frente) e confira o custo de novo.`,
    whyItMatters: 'Ficar dentro do orçamento só vale se o sistema atende o tráfego.',
    severity: 'blocker',
    relatedComponents: report.bottleneckLabel ? [report.bottleneckLabel] : [],
  };
}

/**
 * Cost of the design at the quest's reference workload against its monthly cap (AD-051).
 * Deterministic and independent of the player's slider. Null when the quest has no cap.
 */
export function evaluateCostBudget(problem: Problem, graph: ArchitectureGraph, locale: Locale): CostBudgetReport | null {
  const budget = problem.costBudget;
  if (!budget) return null;
  const g = withBudgetWorkload(normalizeGraph(graph), budget.workload);
  const empty = g.nodes.length === 0;
  const costUsd = empty ? 0 : evaluateSimulation(g, null).monthlyCostUsd;
  const capUsd = budget.monthlyUsd;
  const ratio = capUsd > 0 ? costUsd / capUsd : 0;
  const overPct = Math.round(Math.max(0, ratio - 1) * 1000) / 10;
  const status: CostBudgetStatus = ratio > 1 ? 'over' : ratio >= BUDGET_NEAR_RATIO ? 'near' : 'under';

  let capacityOk: boolean | null = null;
  let headroomFactor: number | null = null;
  let bottleneckLabel: string | null = null;
  if (budget.requireCapacity !== false && !empty) {
    const h = findHeadroom(g);
    if (h) {
      headroomFactor = h.factor;
      capacityOk = h.maxRps >= h.currentRps;
      bottleneckLabel = h.bottleneckLabel;
    } else {
      capacityOk = false;
    }
  }

  const maxPenalty = budget.maxPenalty ?? BUDGET_MAX_PENALTY;
  const penalty = budget.enforcement === 'soft' && status === 'over' ? Math.min(maxPenalty, Math.ceil(overPct / 2)) : 0;
  const base = {
    costUsd,
    capUsd,
    ratio: Math.round(ratio * 1000) / 1000,
    overPct,
    capacityOk,
    headroomFactor,
    bottleneckLabel,
    status,
    enforcement: budget.enforcement,
    penalty,
    workload: { ...budget.workload },
  };

  const issues: FeedbackItem[] = [];
  const codes: CostBudgetReport['codes'] = [];
  if (!empty && status === 'over') {
    issues.push(overIssue(base, locale));
    codes.push('COST_OVER_BUDGET');
  }
  if (!empty && capacityOk === false) {
    issues.push(capacityIssue(base, locale));
    codes.push('BUDGET_CAPACITY');
  }
  return { ...base, issue: issues[0] ?? null, issues, codes };
}
