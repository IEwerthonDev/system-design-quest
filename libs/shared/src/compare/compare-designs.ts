import type { ArchitectureGraph, SimulationSettings } from '../schema/architecture-graph';
import type { Locale, Problem } from '../schema/problem';
import { normalizeGraph, resolveWorkload } from '../schema/normalize-graph';
import { evaluateSimulation } from '../simulation/evaluate-simulation';
import { findHeadroom } from '../simulation/headroom';
import { analyzeTopology } from '../simulation/analyze-topology';
import { evaluateStructuralRubric } from '../judge/evaluate-structural-rubric';
import { withBudgetWorkload } from '../judge/evaluate-cost-budget';

export interface CompareWorkload {
  readRps: number;
  writeRps: number;
}

export interface DesignMetrics {
  headroomFactor: number;
  maxRps: number;
  bottleneckLabel: string | null;
  readP50: number;
  readP99: number;
  writeP99: number;
  availability: number;
  monthlyCostUsd: number;
  structuralScore: number | null;
  judgeScore: number | null;
  findings: { blocker: number; major: number; minor: number };
}

export type Better = 'a' | 'b' | 'tie';

export interface DesignComparison {
  a: DesignMetrics;
  b: DesignMetrics;
  better: Record<keyof DesignMetrics, Better>;
  workload: CompareWorkload;
}

export interface CompareOptions {
  workload: CompareWorkload;
  problem?: Problem;
  locale: Locale;
  judged?: { a?: number; b?: number };
}

const RELATIVE_TIE = 0.02;
const AVAILABILITY_TIE_PP = 0.01;

/** The ratio "100:1" as the read share of traffic, or null. */
function readShareFromRatio(ratio: string | undefined): number | null {
  const m = ratio?.match(/^\s*(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)\s*$/);
  if (!m) return null;
  const r = Number(m[1]);
  const w = Number(m[2]);
  return r + w > 0 ? r / (r + w) : null;
}

/**
 * Workload both sides are compared at: the quest's cost-budget load, else the quest's read/write
 * mix at the current traffic, else the current simulation (AD-052).
 */
export function resolveCompareWorkload(problem: Problem | undefined, current: SimulationSettings | undefined): CompareWorkload {
  if (problem?.costBudget) return { ...problem.costBudget.workload };
  const now = resolveWorkload(current ?? { running: false, speed: 1, traffic: 1, readRatio: 80 });
  const m = problem?.metrics;
  let share: number | null = null;
  if (m?.readRps != null && m.writeRps != null && m.readRps + m.writeRps > 0) share = m.readRps / (m.readRps + m.writeRps);
  else share = readShareFromRatio(m?.readWriteRatio);
  if (share == null) return { readRps: now.readRps, writeRps: now.writeRps };
  const readRps = Math.round(now.rps * share);
  return { readRps, writeRps: now.rps - readRps };
}

export function measureDesign(
  graph: ArchitectureGraph,
  opts: { workload: CompareWorkload; problem?: Problem; locale: Locale; judgeScore?: number },
): DesignMetrics {
  const g = withBudgetWorkload(normalizeGraph(graph), opts.workload);
  const empty = g.nodes.length === 0;
  const ev = evaluateSimulation(g, null);
  const h = empty ? null : findHeadroom(g);
  const findings = { blocker: 0, major: 0, minor: 0 };
  if (!empty) for (const f of analyzeTopology(g, ev, { problemId: opts.problem?.id })) findings[f.severity] += 1;
  const structuralScore =
    opts.problem && !empty ? evaluateStructuralRubric({ problem: opts.problem, graph: g, locale: opts.locale }).scoreHint : null;
  return {
    headroomFactor: h?.factor ?? 0,
    maxRps: h?.maxRps ?? 0,
    bottleneckLabel: h?.bottleneckLabel ?? null,
    readP50: ev.readLatency.p50,
    readP99: ev.readLatency.p99,
    writeP99: ev.writeLatency.p99,
    availability: ev.availability,
    monthlyCostUsd: ev.monthlyCostUsd,
    structuralScore,
    judgeScore: opts.judgeScore ?? null,
    findings,
  };
}

function relative(a: number, b: number, higherIsBetter: boolean): Better {
  const scale = Math.max(Math.abs(a), Math.abs(b));
  if (scale === 0 || Math.abs(a - b) / scale <= RELATIVE_TIE) return 'tie';
  return (a > b) === higherIsBetter ? 'a' : 'b';
}

function nullable(a: number | null, b: number | null, higherIsBetter: boolean): Better {
  if (a == null || b == null) return 'tie';
  return relative(a, b, higherIsBetter);
}

function findingsWeight(f: DesignMetrics['findings']): number {
  return f.blocker * 100 + f.major * 10 + f.minor;
}

export function compareMetrics(a: DesignMetrics, b: DesignMetrics): Record<keyof DesignMetrics, Better> {
  const availabilityDiff = a.availability - b.availability;
  const fa = findingsWeight(a.findings);
  const fb = findingsWeight(b.findings);
  return {
    headroomFactor: relative(a.headroomFactor, b.headroomFactor, true),
    maxRps: relative(a.maxRps, b.maxRps, true),
    bottleneckLabel: 'tie',
    readP50: relative(a.readP50, b.readP50, false),
    readP99: relative(a.readP99, b.readP99, false),
    writeP99: relative(a.writeP99, b.writeP99, false),
    availability: Math.abs(availabilityDiff) <= AVAILABILITY_TIE_PP ? 'tie' : availabilityDiff > 0 ? 'a' : 'b',
    monthlyCostUsd: relative(a.monthlyCostUsd, b.monthlyCostUsd, false),
    structuralScore: nullable(a.structuralScore, b.structuralScore, true),
    judgeScore: nullable(a.judgeScore, b.judgeScore, true),
    findings: fa === fb ? 'tie' : fa < fb ? 'a' : 'b',
  };
}

/** Both designs measured at the same workload object, side by side (AD-052). */
export function compareDesigns(a: ArchitectureGraph, b: ArchitectureGraph, opts: CompareOptions): DesignComparison {
  const workload = { readRps: opts.workload.readRps, writeRps: opts.workload.writeRps };
  const ma = measureDesign(a, { workload, problem: opts.problem, locale: opts.locale, judgeScore: opts.judged?.a });
  const mb = measureDesign(b, { workload, problem: opts.problem, locale: opts.locale, judgeScore: opts.judged?.b });
  return { a: ma, b: mb, better: compareMetrics(ma, mb), workload };
}
