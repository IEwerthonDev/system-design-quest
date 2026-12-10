import type { ArchitectureGraph, ComponentType, PressureLevel } from '@sdq/shared';
/* caminhos diretos: o barrel de @sdq/shared puxaria os catálogos inteiros pra dentro da landing */
/* o núcleo do motor sem caos nem escritas duplicadas: o palco não usa e o chunk de entrada tem orçamento (AD-061) */
import { evaluateSimulationWith } from '@sdq/shared/simulation/evaluate-core';
import { normalizeGraph } from '@sdq/shared/schema/normalize-graph';

/** The tutorial graph (URL shortener): Web → LB → App ×3 → Cache / Banco SQL / Fila. */
export const STAGE_NODES: ReadonlyArray<{ id: string; type: ComponentType; label: string; replicas?: number }> = [
  { id: 'web', type: 'client_web', label: 'Web' },
  { id: 'lb', type: 'load_balancer', label: 'Load Balancer' },
  { id: 'app', type: 'app_server', label: 'App Server', replicas: 3 },
  { id: 'redis', type: 'cache_redis', label: 'Cache' },
  { id: 'db', type: 'sql_db', label: 'Banco SQL' },
  { id: 'mq', type: 'message_queue', label: 'Fila' },
];

export const STAGE_EDGES: ReadonlyArray<{ id: string; from: string; to: string; label?: string }> = [
  { id: 'e1', from: 'web', to: 'lb' },
  { id: 'e2', from: 'lb', to: 'app' },
  { id: 'e3', from: 'app', to: 'redis', label: 'READ' },
  { id: 'e4', from: 'app', to: 'db', label: 'WRITE' },
  { id: 'e5', from: 'app', to: 'mq', label: 'ASYNC' },
];

export const STAGE_MIN_RPS = 500;
export const STAGE_MAX_RPS = 80_000;

/** Slider position 0..1000 ↔ RPS on a log scale (500 → 80.000). */
export function sliderToRps(value: number): number {
  const t = Math.min(1, Math.max(0, value / 1000));
  const rps = STAGE_MIN_RPS * (STAGE_MAX_RPS / STAGE_MIN_RPS) ** t;
  return rps < 1000 ? Math.round(rps / 10) * 10 : Math.round(rps / 100) * 100;
}

export function rpsToSlider(rps: number): number {
  const clamped = Math.min(STAGE_MAX_RPS, Math.max(STAGE_MIN_RPS, rps));
  return Math.round((Math.log(clamped / STAGE_MIN_RPS) / Math.log(STAGE_MAX_RPS / STAGE_MIN_RPS)) * 1000);
}

export function stageGraph(rps: number): ArchitectureGraph {
  const readFrac = 0.8;
  return normalizeGraph({
    nodes: STAGE_NODES.map((n, i) => ({
      id: n.id,
      type: n.type,
      label: n.label,
      position: { x: i * 10, y: 0, z: 0 },
      ...(n.replicas ? { replicas: n.replicas } : {}),
    })),
    edges: STAGE_EDGES.map((e) => ({ id: e.id, from: e.from, to: e.to, direction: 'forward' as const, label: e.label })),
    simulation: {
      running: true,
      speed: 1,
      traffic: 1,
      readRatio: 80,
      rps,
      readRps: rps * readFrac,
      writeRps: rps * (1 - readFrac),
    },
  });
}

export interface StageNodeState {
  level: PressureLevel;
  utilPct: number;
  latencyMs: number;
  reason: string | null;
}

export interface StageState {
  rps: number;
  nodes: Record<string, StageNodeState>;
  edgeRps: Record<string, number>;
  hot: string[];
  bottleneck: { id: string; label: string; reason: string | null } | null;
}

/** Runs the real engine (evaluateSimulation, without chaos or duplicate writes) on the tutorial graph at the given ingress. */
export function evaluateStage(rps: number): StageState {
  const ev = evaluateSimulationWith(stageGraph(rps), null, {});
  const nodes: Record<string, StageNodeState> = {};
  for (const n of STAGE_NODES) {
    nodes[n.id] = {
      level: ev.nodes[n.id] ?? 'ok',
      utilPct: Math.round((ev.runtime[n.id]?.utilization ?? 0) * 100),
      latencyMs: ev.latencyMs[n.id] ?? 0,
      reason: ev.reasons[n.id] ?? null,
    };
  }
  const hot = STAGE_NODES.filter((n) => nodes[n.id]!.level === 'hot').map((n) => n.id);
  const worst = [...STAGE_NODES]
    .filter((n) => nodes[n.id]!.level === 'hot')
    .sort((a, b) => nodes[b.id]!.utilPct - nodes[a.id]!.utilPct)[0];
  return {
    rps,
    nodes,
    edgeRps: ev.edgeRps,
    hot,
    bottleneck: worst
      ? { id: worst.id, label: worst.label, reason: nodes[worst.id]!.reason }
      : null,
  };
}

