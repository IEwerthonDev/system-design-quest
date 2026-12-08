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
  type MissionDisaster,
  type MissionWorkload,
  type Predicate,
  type ProgressState,
  type V2MissionId,
} from '@sdq/shared';
import { flowLayout } from '../blueprint/flow-layout';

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
  /** Label of the node the fault touched (replica_short), for the reveal. */
  faultNode: string | null;
  /** The ficha disaster (`plantInDiagnosis`) the drawing must survive today; null = the plain mission goal. */
  disaster: MissionDisaster | null;
  /** What the broken drawing fails and the fixed one must pass: the mission goal, under `disaster` when there is one. */
  check: Predicate;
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

function plant(graph: ArchitectureGraph, fault: DiagnosisFault): { graph: ArchitectureGraph; node: string | null } | null {
  const g = clone(graph);
  switch (fault) {
    case 'replica_short': {
      const target = g.nodes
        .filter((n) => !SKIP_REPLICAS.has(n.type) && (n.replicas ?? 1) > 1)
        .sort((a, b) => (b.replicas ?? 1) - (a.replicas ?? 1) || a.id.localeCompare(b.id))[0];
      if (!target) return null;
      target.replicas = Math.max(1, Math.floor((target.replicas ?? 1) / 2));
      return { graph: g, node: target.label || target.type };
    }
    case 'cache_off_path': {
      const caches = new Set(g.nodes.filter((n) => n.type === 'cache_redis').map((n) => n.id));
      const before = g.edges.length;
      g.edges = g.edges.filter((e) => !caches.has(e.to) && !caches.has(e.from));
      return g.edges.length < before ? { graph: g, node: null } : null;
    }
    case 'queue_no_consumer': {
      const queues = new Set(g.nodes.filter((n) => n.type === 'message_queue' || n.type === 'kafka').map((n) => n.id));
      const before = g.edges.length;
      g.edges = g.edges.filter((e) => !queues.has(e.from));
      return g.edges.length < before ? { graph: g, node: null } : null;
    }
    case 'limit_too_high': {
      const limiters = g.nodes.filter((n) => n.type === 'rate_limiter' && n.config?.kind === 'rate_limiter');
      if (limiters.length === 0) return null;
      for (const n of limiters) if (n.config?.kind === 'rate_limiter') n.config = { ...n.config, limitPerSec: n.config.limitPerSec * 1000 };
      return { graph: g, node: null };
    }
  }
}

/** The drawing with one fault planted, or null when the fault has nothing to break in it. */
export function plantFault(graph: ArchitectureGraph, fault: DiagnosisFault): ArchitectureGraph | null {
  return plant(graph, fault)?.graph ?? null;
}

/** The mission goal, or the goal while the ficha disaster hits (a `plantInDiagnosis` entry). */
export function diagnosisCheck(objective: Predicate, disaster: MissionDisaster | null): Predicate {
  if (!disaster) return objective;
  return {
    kind: 'underDisaster',
    event: disaster.event,
    ...(disaster.target ? { target: disaster.target } : {}),
    ...(disaster.magnitude != null ? { magnitude: disaster.magnitude } : {}),
    then: objective,
  };
}

interface Candidate {
  fault: DiagnosisFault;
  node: string | null;
  disaster: MissionDisaster | null;
  check: Predicate;
  graph: ArchitectureGraph;
}

const eligibleCache = new Map<string, readonly Candidate[]>();

/**
 * Fault × check pairs that really break this reference: it passes the check and the planted drawing
 * fails it, so the symptom is always there. Checks are the mission goal and, for each ficha disaster
 * marked `plantInDiagnosis`, the goal under that disaster.
 */
export function eligibleFaults(missionId: V2MissionId, base: 'great' | 'ok'): Candidate[] {
  const key = `${missionId}/${base}`;
  let found = eligibleCache.get(key);
  if (!found) {
    found = computeEligibleFaults(missionId, base);
    eligibleCache.set(key, found);
  }
  return found.map((c) => ({ ...c, graph: structuredClone(c.graph) }));
}

function computeEligibleFaults(missionId: V2MissionId, base: 'great' | 'ok'): Candidate[] {
  const mission = getMission(missionId);
  const reference = MISSION_FIXTURES[`${missionId}/${base}`];
  if (!mission || !reference) return [];
  const loaded = withMissionWorkload(reference, mission.workload);
  const checks = [null, ...mission.disasters.filter((d) => d.plantInDiagnosis)].map((disaster) => ({
    disaster,
    check: diagnosisCheck(mission.objective.check, disaster),
  }));
  const out: Candidate[] = [];
  for (const { disaster, check } of checks) {
    if (!checkPredicate(mission.workload, loaded, check).ok) continue;
    for (const fault of DIAGNOSIS_FAULTS) {
      const planted = plant(loaded, fault);
      if (!planted) continue;
      const graph = withMissionWorkload(planted.graph, mission.workload);
      if (!checkPredicate(mission.workload, graph, check).ok) out.push({ fault, node: planted.node, disaster, check, graph });
    }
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
    return {
      date,
      seed,
      open: pool.open,
      missionId,
      base,
      fault: pick.fault,
      faultNode: pick.node,
      disaster: pick.disaster,
      check: pick.check,
      graph: flowLayout(pick.graph),
    };
  }
  throw new Error(`No diagnosis fault breaks ${missionId}`);
}

/** One reading that keeps the check from passing: a metric off its target, or a part of the drawing. */
export type DiagnosisMiss =
  | { kind: 'metric'; metric: Extract<Predicate, { kind: 'metric' }>['metric']; cmp: Extract<Predicate, { kind: 'metric' }>['cmp']; target: number; value: number | null }
  | { kind: 'shape' };

export interface DiagnosisVerdict {
  fixed: boolean;
  /** Why it still breaks (empty when fixed). */
  misses: DiagnosisMiss[];
}

function collectMisses(workload: MissionWorkload, graph: ArchitectureGraph, p: Predicate, wrap: (q: Predicate) => Predicate, out: DiagnosisMiss[]): void {
  switch (p.kind) {
    case 'all':
      for (const sub of p.of) if (!checkPredicate(workload, graph, wrap(sub)).ok) collectMisses(workload, graph, sub, wrap, out);
      return;
    case 'any':
      if (p.of[0]) collectMisses(workload, graph, p.of[0], wrap, out);
      return;
    case 'underDisaster': {
      const { then, ...rest } = p;
      collectMisses(workload, graph, then, (q) => wrap({ ...rest, then: q }), out);
      return;
    }
    case 'atLoad': {
      const { then, ...rest } = p;
      collectMisses(workload, graph, then, (q) => wrap({ ...rest, then: q }), out);
      return;
    }
    case 'metric': {
      const r = checkPredicate(workload, graph, wrap(p));
      out.push({ kind: 'metric', metric: p.metric, cmp: p.cmp, target: p.value, value: typeof r.value === 'number' ? r.value : null });
      return;
    }
    default:
      if (!out.some((m) => m.kind === 'shape')) out.push({ kind: 'shape' });
  }
}

/** Runs today's check on the player's drawing, at the mission load, and says what still fails. */
export function checkDiagnosisFix(diagnosis: Pick<DailyDiagnosis, 'missionId' | 'check'>, graph: ArchitectureGraph): DiagnosisVerdict {
  const mission = getMission(diagnosis.missionId);
  if (!mission) return { fixed: false, misses: [{ kind: 'shape' }] };
  const loaded = withMissionWorkload(graph, mission.workload);
  if (checkPredicate(mission.workload, loaded, diagnosis.check).ok) return { fixed: true, misses: [] };
  const misses: DiagnosisMiss[] = [];
  collectMisses(mission.workload, loaded, diagnosis.check, (q) => q, misses);
  return { fixed: false, misses: misses.length ? misses : [{ kind: 'shape' }] };
}
