import type { ArchitectureGraph, CacheConfig } from '../schema/architecture-graph';
import { normalizeGraph } from '../schema/normalize-graph';
import { nodesOfType } from '../missions/graph-queries';
import type { EstimateMeasure, Mission } from '../missions/types';

/** Half an order of magnitude either way (MISSOES-V2 §2.1). */
export function estimateWithinTolerance(value: number, expected: number): boolean {
  if (!Number.isFinite(value) || expected <= 0) return false;
  return value >= expected / 3 && value <= expected * 3;
}

export const DEFAULT_WS_CONNECTIONS_PER_REPLICA = 100_000;

export interface EstimateFact {
  id: string;
  /** The mission's number for this sum. */
  answer: number;
  /** What the player typed, when they did. */
  guess: number | null;
  ok: boolean | null;
  feedsWorkload: 'totalRps' | 'peakMultiplier' | null;
  /** What the drawing has for the same thing, when the sum sizes a part of it. */
  drawing: { kind: EstimateMeasure['kind']; value: number } | null;
}

export interface MissionLoadFacts {
  totalRps: number;
  readRatio: number;
  connections: number | null;
  estimates: EstimateFact[];
}

export function measureDrawing(graph: ArchitectureGraph, measure: EstimateMeasure): number {
  const nodes = nodesOfType(graph, measure.type);
  if (measure.kind === 'replicas') return nodes.reduce((sum, n) => sum + (n.replicas ?? 1), 0);
  if (measure.kind === 'connections') {
    return nodes.reduce((sum, n) => {
      const cfg = n.config as { connectionsPerReplica?: number } | undefined;
      return sum + (n.replicas ?? 1) * (cfg?.connectionsPerReplica ?? DEFAULT_WS_CONNECTIONS_PER_REPLICA);
    }, 0);
  }
  return nodes.reduce((sum, n) => sum + ((n.config as CacheConfig | undefined)?.maxMemoryGb ?? 0) * 1024 * (n.replicas ?? 1), 0);
}

/**
 * The mission load as the canvas shows it (F2): the mission's numbers, the player's estimates next to
 * them and, for sums that size a part of the drawing, what the drawing has today.
 */
export function missionLoadFacts(mission: Mission, estimates: Readonly<Record<string, number>>, graph: ArchitectureGraph): MissionLoadFacts {
  const g = normalizeGraph(graph);
  return {
    totalRps: mission.workload.totalRps,
    readRatio: mission.workload.readRatio,
    connections: mission.workload.connections ?? null,
    estimates: mission.estimate.map((q) => {
      const guess = Number.isFinite(estimates[q.id]) ? estimates[q.id]! : null;
      return {
        id: q.id,
        answer: q.answer,
        guess,
        ok: guess == null ? null : estimateWithinTolerance(guess, q.answer),
        feedsWorkload: q.feedsWorkload ?? null,
        drawing: q.measure ? { kind: q.measure.kind, value: measureDrawing(g, q.measure) } : null,
      };
    }),
  };
}
