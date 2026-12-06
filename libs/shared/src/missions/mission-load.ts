import type { ArchitectureGraph, FanOutRule, SimulationSettings } from '../schema/architecture-graph';
import { normalizeGraph } from '../schema/normalize-graph';
import { findHeadroom, type Headroom } from '../simulation/headroom';
import { typesOf } from './graph-queries';
import type { Mission, MissionWorkload } from './types';

/** The mission load on the player's drawing; the player's own workload settings are thrown away. */
export function withMissionWorkload(graph: ArchitectureGraph, workload: MissionWorkload, multiplier = 1): ArchitectureGraph {
  const rps = Math.max(1, workload.totalRps * multiplier);
  const simulation: SimulationSettings = {
    running: false,
    speed: 1,
    traffic: 1,
    readRatio: Math.min(100, Math.max(0, workload.readRatio)),
    rps,
    growthFactor: 1,
    ...(workload.excessShare ? { excessShare: workload.excessShare } : {}),
    ...(workload.fanOut ? { fanOut: Array.isArray(workload.fanOut) ? [...workload.fanOut] : [workload.fanOut as FanOutRule] } : {}),
    ...(workload.flows?.length
      ? { flows: workload.flows.map((f) => ({ id: f.id, share: f.share, readRatio: f.readRatio, entry: [...typesOf(f.entry)] })) }
      : {}),
    ...(workload.connections ? { concurrentUsers: workload.connections * multiplier } : {}),
  };
  return normalizeGraph({ nodes: graph.nodes, edges: graph.edges, simulation });
}

/** Capacity at a mission load (scaled by `multiplier`); the player's own load settings are ignored. */
export function headroomAtMissionLoad(graph: ArchitectureGraph, workload: MissionWorkload, multiplier = 1): Headroom | null {
  return findHeadroom(withMissionWorkload(graph, workload, multiplier));
}

/**
 * Capacity shown by the HUD status line and by the mission's capacity step: in a v2 mission both read the
 * mission load and mix, so their numbers agree; elsewhere the player's own load settings decide.
 */
export function statusHeadroom(graph: ArchitectureGraph, mission?: Pick<Mission, 'workload'> | null): Headroom | null {
  return mission ? headroomAtMissionLoad(graph, mission.workload) : findHeadroom(graph);
}

const LOCKED_FIELDS = ['rps', 'readRatio', 'excessShare', 'concurrentUsers', 'fanOut', 'flows'] as const;

/**
 * The mission's load on the simulation settings (C4): only running, speed and the availability target stay
 * the player's, so Métricas, Achados, Mentor and Incidente see the same load as the judge, the cap and the goals.
 */
export function lockSimulationToMission(current: SimulationSettings | undefined, workload: MissionWorkload): SimulationSettings {
  const mission = withMissionWorkload({ nodes: [], edges: [] }, workload).simulation!;
  return {
    ...mission,
    running: current?.running ?? false,
    speed: current?.speed ?? mission.speed,
    ...(current?.targetAvailability !== undefined ? { targetAvailability: current.targetAvailability } : {}),
  };
}

export function isLockedToMission(current: SimulationSettings | undefined, workload: MissionWorkload): boolean {
  if (!current) return false;
  const mission = lockSimulationToMission(current, workload);
  return LOCKED_FIELDS.every((key) =>
    key === 'readRatio'
      ? Math.abs((current.readRatio ?? 0) - mission.readRatio) < 0.5
      : JSON.stringify(current[key] ?? null) === JSON.stringify(mission[key] ?? null),
  );
}
