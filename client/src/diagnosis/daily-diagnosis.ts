import {
  checkPredicate,
  dailySeed,
  utcDay,
  getMission,
  missionTrack,
  mulberry32,
  withMissionWorkload,
  MISSION_FIXTURES,
  type ArchitectureGraph,
  type ComponentType,
  type ProgressState,
  type V2MissionId,
} from '@sdq/shared';

/** Faults the Diagnóstico plants in a reference drawing (MISSOES-V2 §3.3). */
export type DiagnosisFault = 'replica_short' | 'cache_off_path' | 'queue_no_consumer' | 'limit_too_high';

export const DIAGNOSIS_FAULTS: readonly DiagnosisFault[] = ['replica_short', 'cache_off_path', 'queue_no_consumer', 'limit_too_high'];

export interface DailyDiagnosis {
  /** UTC day, YYYY-MM-DD. */
  date: string;
  seed: number;
  /** Open once F1 is sealed; before that the board shows why it is locked. */
  open: boolean;
  missionId: V2MissionId;
  base: 'great' | 'ok';
  fault: DiagnosisFault;
  /** The broken drawing at the mission load, ready for the free lab. */
  graph: ArchitectureGraph;
}

export { dailySeed, utcDay };

/** Missions the draw can pick: only the sealed ones, in track order; with no seal, the F1 only (locked). */
export function diagnosisPool(state: ProgressState): { open: boolean; missions: V2MissionId[] } {
  const sealed = missionTrack(state).filter((m) => m.sealed).map((m) => m.id);
  return sealed.length > 0 ? { open: true, missions: sealed } : { open: false, missions: ['url-shortener'] };
}

const SKIP_REPLICAS = new Set<ComponentType>(['client_web', 'client_mobile']);

function clone(graph: ArchitectureGraph): ArchitectureGraph {
  return JSON.parse(JSON.stringify(graph)) as ArchitectureGraph;
}

/** The drawing with one fault planted, or null when the fault has nothing to break in it. */
export function plantFault(graph: ArchitectureGraph, fault: DiagnosisFault): ArchitectureGraph | null {
  const g = clone(graph);
  switch (fault) {
    case 'replica_short': {
      const target = g.nodes
        .filter((n) => !SKIP_REPLICAS.has(n.type) && (n.replicas ?? 1) > 1)
        .sort((a, b) => (b.replicas ?? 1) - (a.replicas ?? 1) || a.id.localeCompare(b.id))[0];
      if (!target) return null;
      target.replicas = Math.max(1, Math.floor((target.replicas ?? 1) / 2));
      return g;
    }
    case 'cache_off_path': {
      const caches = new Set(g.nodes.filter((n) => n.type === 'cache_redis').map((n) => n.id));
      const before = g.edges.length;
      g.edges = g.edges.filter((e) => !caches.has(e.to) && !caches.has(e.from));
      return g.edges.length < before ? g : null;
    }
    case 'queue_no_consumer': {
      const queues = new Set(g.nodes.filter((n) => n.type === 'message_queue' || n.type === 'kafka').map((n) => n.id));
      const before = g.edges.length;
      g.edges = g.edges.filter((e) => !queues.has(e.from));
      return g.edges.length < before ? g : null;
    }
    case 'limit_too_high': {
      const limiters = g.nodes.filter((n) => n.type === 'rate_limiter' && n.config?.kind === 'rate_limiter');
      if (limiters.length === 0) return null;
      for (const n of limiters) if (n.config?.kind === 'rate_limiter') n.config = { ...n.config, limitPerSec: n.config.limitPerSec * 1000 };
      return g;
    }
  }
}

/** Faults that really break the mission objective when planted in this drawing (the symptom is always visible). */
const eligibleCache = new Map<string, ReadonlyArray<{ fault: DiagnosisFault; graph: ArchitectureGraph }>>();

export function eligibleFaults(missionId: V2MissionId, base: 'great' | 'ok'): Array<{ fault: DiagnosisFault; graph: ArchitectureGraph }> {
  const key = `${missionId}/${base}`;
  let found = eligibleCache.get(key);
  if (!found) {
    found = computeEligibleFaults(missionId, base);
    eligibleCache.set(key, found);
  }
  return found.map(({ fault, graph }) => ({ fault, graph: structuredClone(graph) }));
}

function computeEligibleFaults(missionId: V2MissionId, base: 'great' | 'ok'): Array<{ fault: DiagnosisFault; graph: ArchitectureGraph }> {
  const mission = getMission(missionId);
  const reference = MISSION_FIXTURES[`${missionId}/${base}`];
  if (!mission || !reference) return [];
  const loaded = withMissionWorkload(reference, mission.workload);
  if (!checkPredicate(mission.workload, loaded, mission.objective.check).ok) return [];
  const out: Array<{ fault: DiagnosisFault; graph: ArchitectureGraph }> = [];
  for (const fault of DIAGNOSIS_FAULTS) {
    const planted = plantFault(loaded, fault);
    if (!planted) continue;
    const graph = withMissionWorkload(planted, mission.workload);
    if (!checkPredicate(mission.workload, graph, mission.objective.check).ok) out.push({ fault, graph });
  }
  return out;
}

/** Today's broken drawing: a sealed mission, its "ótimo" (or "ok") reference and one planted fault, all from the daily seed. */
export function dailyDiagnosis(state: ProgressState, now: Date): DailyDiagnosis {
  const date = utcDay(now);
  const seed = dailySeed(date);
  const rand = mulberry32(seed);
  const pool = diagnosisPool(state);
  const missionId = pool.missions[Math.floor(rand() * pool.missions.length)]!;
  const bases: Array<'great' | 'ok'> = rand() < 0.5 ? ['great', 'ok'] : ['ok', 'great'];
  for (const base of bases) {
    const options = eligibleFaults(missionId, base);
    if (options.length === 0) continue;
    const pick = options[Math.floor(rand() * options.length)]!;
    return { date, seed, open: pool.open, missionId, base, fault: pick.fault, graph: pick.graph };
  }
  throw new Error(`No diagnosis fault breaks ${missionId}`);
}
