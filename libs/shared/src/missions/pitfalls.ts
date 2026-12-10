import type { ArchitectureGraph } from '../schema/architecture-graph';
import { checkPredicate, withMissionWorkload } from './evaluate-mission';
import type { Mission, MissionPitfall } from './types';

/** The ficha pitfalls this drawing falls into, at the mission load, in ficha order. */
export function triggeredPitfalls(mission: Pick<Mission, 'pitfalls' | 'workload'> & { id?: string }, graph: ArchitectureGraph): MissionPitfall[] {
  if (graph.nodes.length === 0) return [];
  const loaded = withMissionWorkload(graph, mission.workload);
  return mission.pitfalls.filter((p) => p.trap && checkPredicate(mission.workload, loaded, p.trap, mission.id).ok);
}
