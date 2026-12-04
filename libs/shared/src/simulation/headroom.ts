import type { ArchitectureGraph, SimulationSettings } from '../schema/architecture-graph';
import { normalizeGraph, resolveIngressRps } from '../schema/normalize-graph';
import { evaluateSimulation, type SimulationEvaluation } from './evaluate-simulation';

export interface Headroom {
  /** Highest ingress the design serves without any node above capacity. */
  maxRps: number;
  currentRps: number;
  /** maxRps / currentRps: below 1 the design is already over capacity. */
  factor: number;
  /** First node to saturate as load grows. */
  bottleneckId: string | null;
  bottleneckLabel: string | null;
}

const SEARCH_STEPS = 28;
const CEILING_RPS = 5_000_000;

function withIngress(graph: ArchitectureGraph, rps: number): ArchitectureGraph {
  const sim = graph.simulation as SimulationSettings;
  const readFrac = (sim.readRps ?? 0) + (sim.writeRps ?? 0) > 0 ? (sim.readRps ?? 0) / ((sim.readRps ?? 0) + (sim.writeRps ?? 0)) : sim.readRatio / 100;
  return { ...graph, simulation: { ...sim, rps, readRps: rps * readFrac, writeRps: rps * (1 - readFrac), growthFactor: 1 } };
}

function saturated(evaluation: SimulationEvaluation): boolean {
  return Object.values(evaluation.nodes).includes('hot');
}

function hottest(graph: ArchitectureGraph, evaluation: SimulationEvaluation): string | null {
  let best: string | null = null;
  let bestUtil = 0;
  for (const node of graph.nodes) {
    const runtime = evaluation.runtime[node.id];
    const util = (runtime?.utilization ?? 0) + ((runtime?.queueLagSeconds ?? 0) > 0 ? 1 : 0);
    if (util > bestUtil) {
      bestUtil = util;
      best = node.id;
    }
  }
  return best;
}

/** How much traffic the design can take before something saturates, and what saturates first. */
export function findHeadroom(graph: ArchitectureGraph): Headroom | null {
  const normalized = normalizeGraph(graph);
  if (normalized.nodes.length === 0 || normalized.edges.length === 0) return null;
  const currentRps = resolveIngressRps(normalized.simulation as SimulationSettings);

  let low = 0;
  let high = 1;
  while (high < CEILING_RPS && !saturated(evaluateSimulation(withIngress(normalized, high)))) {
    low = high;
    high *= 4;
  }
  if (high >= CEILING_RPS && !saturated(evaluateSimulation(withIngress(normalized, CEILING_RPS)))) {
    return { maxRps: CEILING_RPS, currentRps, factor: CEILING_RPS / Math.max(currentRps, 1), bottleneckId: null, bottleneckLabel: null };
  }
  for (let i = 0; i < SEARCH_STEPS && high - low > 1; i++) {
    const mid = (low + high) / 2;
    if (saturated(evaluateSimulation(withIngress(normalized, mid)))) high = mid;
    else low = mid;
  }

  const atLimit = evaluateSimulation(withIngress(normalized, high));
  const bottleneckId = hottest(normalized, atLimit);
  const node = normalized.nodes.find((n) => n.id === bottleneckId);
  const maxRps = Math.floor(low);
  return {
    maxRps,
    currentRps,
    factor: Math.round((maxRps / Math.max(currentRps, 1)) * 100) / 100,
    bottleneckId,
    bottleneckLabel: node?.label ?? node?.type ?? null,
  };
}
