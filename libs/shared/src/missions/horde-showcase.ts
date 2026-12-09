import type { ArchitectureGraph } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import type { ProgressState } from '../progress/progress';
import { evaluateSimulation } from '../simulation/evaluate-simulation';
import { healthTone, nodeHealth, type HealthTone } from '../simulation/node-health';
import { roleOf } from '../simulation/traffic-flow';
import { getMission, MISSION_FIXTURES, MISSIONS } from './fichas';
import { withMissionWorkload } from './mission-load';
import type { MissionId } from './types';

/** Where the drawing on the home arena comes from: the player's unfinished drawing, the last sealed mission, or the first one. */
export type ShowcaseOrigin = 'draft' | 'sealed' | 'sample';

export interface ShowcaseSource {
  missionId: MissionId;
  origin: ShowcaseOrigin;
  graph: ArchitectureGraph;
}

export interface ShowcaseDraft {
  problemId: string;
  graph: ArchitectureGraph;
}

export interface ShowcaseNode {
  id: string;
  type: ComponentType;
  label: string;
  source: boolean;
  /** 0–1, `nodeHealth` at this moment of the wave. */
  hp: number;
  tone: HealthTone;
  utilization: number;
  /** Requests per second this node turns away. */
  lostRps: number;
}

export interface ShowcaseEdge {
  id: string;
  from: string;
  to: string;
  rps: number;
}

export interface ShowcaseFrame {
  second: number;
  multiplier: number;
  rps: number;
  nodes: ShowcaseNode[];
  edges: ShowcaseEdge[];
  /** Nodes losing requests, the worst first (at most 3), for the floating damage. */
  wounded: Array<{ id: string; lostRps: number }>;
  availability: number;
}

export const SHOWCASE_LOOP_SECONDS = 16;
export const SHOWCASE_MAX_NODES = 14;
const CALM = 0.45;
const PEAK = 1.9;

/** A drawing the arena can show: at least one traffic source, one other piece and one connection. */
export function isShowcaseGraph(graph: ArchitectureGraph | null | undefined): graph is ArchitectureGraph {
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return false;
  if (graph.nodes.length < 2 || graph.nodes.length > SHOWCASE_MAX_NODES || graph.edges.length === 0) return false;
  const sources = graph.nodes.filter((n) => roleOf(n) === 'source');
  return sources.length > 0 && sources.length < graph.nodes.length;
}

/**
 * The drawing the home arena throws the horde at: the player's own unfinished drawing of a track mission, else
 * the "ok" reference of the last mission the player sealed (the later on the track on a tie; no spoiler: it is already beaten), else the first mission's.
 */
export function showcaseSource(progress: ProgressState, draft?: ShowcaseDraft | null): ShowcaseSource {
  const draftMission = draft ? getMission(draft.problemId) : undefined;
  if (draft && draftMission && isShowcaseGraph(draft.graph)) {
    return { missionId: draftMission.id, origin: 'draft', graph: draft.graph };
  }
  const sealed = MISSIONS.map((m, i) => ({ m, i }))
    .filter(({ m }) => progress.quests[m.id]?.sealed === true)
    .sort((a, b) => (progress.quests[b.m.id]!.updatedAt ?? '').localeCompare(progress.quests[a.m.id]!.updatedAt ?? '') || b.i - a.i)
    .map(({ m }) => m);
  const pick = sealed.find((m) => isShowcaseGraph(MISSION_FIXTURES[`${m.id}/ok`]));
  if (pick) return { missionId: pick.id, origin: 'sealed', graph: MISSION_FIXTURES[`${pick.id}/ok`]! };
  const first = MISSIONS[0]!;
  return { missionId: first.id, origin: 'sample', graph: MISSION_FIXTURES[`${first.id}/ok`]! };
}

/** Mission load multiplier along the loop: calm, a surge past the mission load, the peak, and back. */
export function surgeMultiplier(second: number): number {
  const phase = (((second % SHOWCASE_LOOP_SECONDS) + SHOWCASE_LOOP_SECONDS) % SHOWCASE_LOOP_SECONDS) / SHOWCASE_LOOP_SECONDS;
  const wave = (1 - Math.cos(phase * Math.PI * 2)) / 2;
  return CALM + (PEAK - CALM) * wave ** 1.4;
}

/** The real engine on the showcase drawing at the mission load × `multiplier`. */
export function showcaseFrame(source: ShowcaseSource, multiplier: number, second = 0): ShowcaseFrame {
  const mission = getMission(source.missionId)!;
  const graph = withMissionWorkload(source.graph, mission.workload, multiplier);
  const ev = evaluateSimulation(graph);
  const nodes: ShowcaseNode[] = graph.nodes.map((n) => {
    const rt = ev.runtime[n.id];
    const offered = (rt?.servedRps ?? 0) + (rt?.droppedRps ?? 0);
    const lostRps = Math.max(0, rt?.droppedRps ?? 0);
    const source = roleOf(n) === 'source';
    const hp = source ? 1 : nodeHealth({ utilization: rt?.utilization ?? 0, refused: offered > 0 ? lostRps / offered : 0 });
    return { id: n.id, type: n.type, label: n.label ?? n.type, source, hp, tone: healthTone(hp), utilization: rt?.utilization ?? 0, lostRps: source ? 0 : lostRps };
  });
  const wounded = nodes
    .filter((n) => n.lostRps >= 1)
    .sort((a, b) => b.lostRps - a.lostRps)
    .slice(0, 3)
    .map((n) => ({ id: n.id, lostRps: n.lostRps }));
  return {
    second,
    multiplier,
    rps: graph.simulation?.rps ?? 0,
    nodes,
    edges: graph.edges.map((e) => ({ id: e.id, from: e.from, to: e.to, rps: ev.edgeRps[e.id] ?? 0 })),
    wounded,
    availability: ev.availability,
  };
}

/** `steps` frames spread evenly over one loop, computed once so the arena never runs the engine per animation frame. */
export function showcaseTimeline(source: ShowcaseSource, steps = 16): ShowcaseFrame[] {
  const n = Math.max(2, Math.floor(steps));
  return Array.from({ length: n }, (_, i) => {
    const second = (i / n) * SHOWCASE_LOOP_SECONDS;
    return showcaseFrame(source, surgeMultiplier(second), second);
  });
}

/** The frame showing the worst moment of the loop: what a still arena (reduced motion, effects off) shows. */
export function showcasePeak(timeline: readonly ShowcaseFrame[]): ShowcaseFrame {
  return timeline.reduce((worst, f) => (f.multiplier > worst.multiplier ? f : worst), timeline[0]!);
}
