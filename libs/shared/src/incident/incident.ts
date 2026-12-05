import type { ArchitectureGraph } from '../schema/architecture-graph';
import { normalizeGraph } from '../schema/normalize-graph';
import { evaluateSimulation } from '../simulation/evaluate-simulation';
import { getChaosEvent, type ChaosEventId } from '../resilience/failure-catalog';
import { pickChaosTarget } from '../resilience/chaos-modifiers';
import type { SloTargets } from '../resilience/derive-live-metrics';
import { componentDisplayName } from '../catalog/component-catalog';
import type { IncidentGrade } from '../progress/xp';
import { mulberry32 } from './prng';
import { diffGraphs, type GraphChange } from './diff-graphs';

export const INCIDENT_ONSET_S = 10;
export const INCIDENT_DURATION_S = 130;
export const INCIDENT_NO_IMPACT_WINDOW_S = 15;
export const INCIDENT_RECOVERY_TICKS = 5;
export const DEFAULT_LATENCY_TARGET_MS = 200;

/** Events a seeded scenario can pick: each one changes the system enough to be worth a drill. */
export const INCIDENT_EVENT_POOL: readonly ChaosEventId[] = [
  'instance_crash',
  'cpu_spike',
  'traffic_surge',
  'network_partition',
  'high_latency',
  'connection_flap',
  'cache_stampede',
];

export interface IncidentScenario {
  seed: number;
  eventId: ChaosEventId;
  targetNodeId: string | null;
  targetLabel: string | null;
  onsetAt: number;
  endAt: number;
  slo: Required<SloTargets>;
}

export type TimelineKind = 'incident' | 'alert' | 'ack' | 'action' | 'recover' | 'end';

/** Text is resolved at render time from `textKey` + `vars` (both locales). */
export interface TimelineEntry {
  t: number;
  kind: TimelineKind;
  textKey: string;
  vars: Record<string, string | number>;
}

export interface IncidentTick {
  t: number;
  availability: number;
  p99: number;
  servedRps: number;
  failedRps: number;
  sloMet: boolean;
}

export interface IncidentState {
  scenario: IncidentScenario;
  t: number;
  ticks: IncidentTick[];
  timeline: TimelineEntry[];
  alertAt: number | null;
  ackAt: number | null;
  mitigatedAt: number | null;
  /** The design held the SLO without any change (no alert within the detection window). */
  noImpact: boolean;
  failedRequests: number;
  errorBudgetUsedPct: number;
  status: 'calm' | 'active' | 'mitigated' | 'ended';
  /** Consecutive SLO-met ticks after the alert. */
  metStreak: number;
  /** Σ ingress over the active window, for the error budget. */
  servedTotal: number;
}

export interface CreateScenarioOptions {
  seed: number;
  eventId?: ChaosEventId;
  targetNodeId?: string | null;
  slo: SloTargets;
  onsetAt?: number;
  durationS?: number;
}

function labelFor(graph: ArchitectureGraph, id: string | null): string | null {
  if (!id) return null;
  const n = graph.nodes.find((x) => x.id === id);
  return n ? n.label?.trim() || componentDisplayName(n.type) : null;
}

export function createScenario(graph: ArchitectureGraph, opts: CreateScenarioOptions): IncidentScenario {
  const g = normalizeGraph(graph);
  const rand = mulberry32(opts.seed);
  const eventId = opts.eventId ?? INCIDENT_EVENT_POOL[Math.floor(rand() * INCIDENT_EVENT_POOL.length)]!;
  const def = getChaosEvent(eventId);
  let targetNodeId: string | null = null;
  if (def?.scope === 'targeted') {
    if (opts.targetNodeId && g.nodes.some((n) => n.id === opts.targetNodeId)) {
      targetNodeId = opts.targetNodeId;
    } else {
      const pressure = evaluateSimulation(g, null).nodes;
      targetNodeId = pickChaosTarget(g, undefined, pressure);
    }
  }
  const onsetAt = opts.onsetAt ?? INCIDENT_ONSET_S;
  return {
    seed: opts.seed,
    eventId,
    targetNodeId,
    targetLabel: labelFor(g, targetNodeId),
    onsetAt,
    endAt: onsetAt + (opts.durationS ?? INCIDENT_DURATION_S - INCIDENT_ONSET_S),
    slo: {
      availabilityTarget: opts.slo.availabilityTarget ?? 99.9,
      latencyP99TargetMs: opts.slo.latencyP99TargetMs ?? DEFAULT_LATENCY_TARGET_MS,
    },
  };
}

export function startIncident(scenario: IncidentScenario): IncidentState {
  return {
    scenario,
    t: 0,
    ticks: [],
    timeline: [],
    alertAt: null,
    ackAt: null,
    mitigatedAt: null,
    noImpact: false,
    failedRequests: 0,
    errorBudgetUsedPct: 0,
    status: 'calm',
    metStreak: 0,
    servedTotal: 0,
  };
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function oneTick(s: IncidentState, graph: ArchitectureGraph): IncidentState {
  if (s.status === 'ended') return s;
  const sc = s.scenario;
  const t = s.t + 1;
  const timeline = [...s.timeline];
  if (t >= sc.endAt) {
    timeline.push({ t: sc.endAt, kind: 'end', textKey: 'incident.tl.end', vars: {} });
    return { ...s, t: sc.endAt, timeline, status: 'ended' };
  }
  const active = t >= sc.onsetAt;
  const ev = evaluateSimulation(graph, active ? { eventId: sc.eventId, targetNodeId: sc.targetNodeId ?? undefined } : null);
  const availability = ev.availability;
  const p99 = ev.p99LatencyMs;
  const ingress = ev.ingressRps;
  const failedRps = Math.max(0, ingress * (1 - availability / 100));
  const sloMet = availability >= sc.slo.availabilityTarget && availability > 0 && p99 <= sc.slo.latencyP99TargetMs;
  const tick: IncidentTick = { t, availability: Math.round(availability * 100) / 100, p99: round1(p99), servedRps: Math.round(ev.servedRps), failedRps: Math.round(failedRps), sloMet };
  let { alertAt, mitigatedAt, metStreak, failedRequests, servedTotal, status, noImpact } = s;
  if (active) {
    if (t === sc.onsetAt) {
      const def = getChaosEvent(sc.eventId);
      timeline.push({
        t,
        kind: 'incident',
        textKey: sc.targetLabel ? 'incident.tl.onsetTarget' : 'incident.tl.onset',
        vars: { eventPt: def?.labelPt ?? sc.eventId, eventEn: def?.labelEn ?? sc.eventId, target: sc.targetLabel ?? '' },
      });
      status = 'active';
    }
    failedRequests += failedRps;
    servedTotal += ingress;
    if (alertAt == null && !sloMet && status === 'active') {
      alertAt = t;
      const latencyBreach = availability >= sc.slo.availabilityTarget;
      timeline.push({
        t,
        kind: 'alert',
        textKey: latencyBreach ? 'incident.tl.alertLatency' : 'incident.tl.alertAvailability',
        vars: latencyBreach
          ? { p99: round1(p99), target: sc.slo.latencyP99TargetMs }
          : { availability: round1(availability * 100) / 100, target: sc.slo.availabilityTarget },
      });
    }
    if (status === 'active' && alertAt == null && t >= sc.onsetAt + INCIDENT_NO_IMPACT_WINDOW_S) {
      noImpact = true;
      status = 'mitigated';
      mitigatedAt = t;
      timeline.push({ t, kind: 'recover', textKey: 'incident.tl.noImpact', vars: {} });
    }
    if (status === 'active' && alertAt != null) {
      metStreak = sloMet ? metStreak + 1 : 0;
      if (metStreak >= INCIDENT_RECOVERY_TICKS) {
        status = 'mitigated';
        mitigatedAt = t;
        timeline.push({ t, kind: 'recover', textKey: 'incident.tl.recover', vars: { ttm: t - sc.onsetAt } });
      }
    }
  }
  const budget = ((100 - sc.slo.availabilityTarget) / 100) * servedTotal;
  return {
    ...s,
    t,
    ticks: [...s.ticks, tick],
    timeline,
    alertAt,
    mitigatedAt,
    metStreak,
    failedRequests,
    servedTotal,
    noImpact,
    status,
    errorBudgetUsedPct: budget > 0 ? Math.round((failedRequests / budget) * 1000) / 10 : 0,
  };
}

/** Advances `dt` game seconds (one engine evaluation per second). Chaos is on from onsetAt until endAt. */
export function stepIncident(s: IncidentState, graph: ArchitectureGraph, dt: number): IncidentState {
  let next = s;
  for (let i = 0; i < Math.max(0, Math.floor(dt)); i++) {
    if (next.status === 'ended') break;
    next = oneTick(next, graph);
  }
  return next;
}

export function acknowledgeIncident(s: IncidentState): IncidentState {
  if (s.ackAt != null || s.status === 'calm' || s.status === 'ended') return s;
  return { ...s, ackAt: s.t, timeline: [...s.timeline, { t: s.t, kind: 'ack', textKey: 'incident.tl.ack', vars: {} }] };
}

export function endIncident(s: IncidentState): IncidentState {
  if (s.status === 'ended') return s;
  return { ...s, status: 'ended', scenario: { ...s.scenario, endAt: s.t }, timeline: [...s.timeline, { t: s.t, kind: 'end', textKey: 'incident.tl.endEarly', vars: {} }] };
}

function changeEntry(t: number, c: GraphChange): TimelineEntry {
  switch (c.kind) {
    case 'replicas':
      return { t, kind: 'action', textKey: 'incident.tl.replicas', vars: { label: c.label, from: c.from, to: c.to } };
    case 'node_added':
      return { t, kind: 'action', textKey: 'incident.tl.nodeAdded', vars: { label: c.label } };
    case 'node_removed':
      return { t, kind: 'action', textKey: 'incident.tl.nodeRemoved', vars: { label: c.label } };
    case 'config':
      return { t, kind: 'action', textKey: 'incident.tl.config', vars: { label: c.label, field: c.field, from: c.from, to: c.to } };
    case 'edge_added':
      return { t, kind: 'action', textKey: 'incident.tl.edgeAdded', vars: { from: c.from, to: c.to } };
    case 'edge_removed':
      return { t, kind: 'action', textKey: 'incident.tl.edgeRemoved', vars: { from: c.from, to: c.to } };
  }
}

/** Live edits during the incident become timeline entries; the chaos event stays on. */
export function recordAction(s: IncidentState, prev: ArchitectureGraph, next: ArchitectureGraph): IncidentState {
  if (s.status === 'ended') return s;
  const changes = diffGraphs(prev, next);
  if (changes.length === 0) return s;
  return { ...s, metStreak: 0, timeline: [...s.timeline, ...changes.map((c) => changeEntry(s.t, c))] };
}

export interface IncidentGradeReport {
  grade: IncidentGrade;
  ttdS: number | null;
  ttaS: number | null;
  ttmS: number | null;
  failedRequests: number;
  budgetUsedPct: number;
  resilientByDesign: boolean;
  minAvailability: number | null;
  peakP99: number | null;
}

/** S ≤ 30 s and ≤ 50 % budget · A ≤ 60 s and ≤ 100 % · B mitigated · C acknowledged within 20 s of the alert · D. */
export function gradeIncident(s: IncidentState): IncidentGradeReport {
  const onset = s.scenario.onsetAt;
  const after = s.ticks.filter((k) => k.t >= onset);
  const ttdS = s.alertAt != null ? s.alertAt - onset : null;
  const ttaS = s.ackAt != null ? s.ackAt - onset : null;
  const ttmS = s.mitigatedAt != null && !s.noImpact ? s.mitigatedAt - onset : s.noImpact ? 0 : null;
  const budget = s.errorBudgetUsedPct;
  let grade: IncidentGrade = 'D';
  if (s.noImpact) grade = 'S';
  else if (ttmS != null && ttmS <= 30 && budget <= 50) grade = 'S';
  else if (ttmS != null && ttmS <= 60 && budget <= 100) grade = 'A';
  else if (ttmS != null) grade = 'B';
  else if (s.ackAt != null && s.ackAt - (s.alertAt ?? onset) <= 20) grade = 'C';
  return {
    grade,
    ttdS,
    ttaS,
    ttmS,
    failedRequests: Math.round(s.failedRequests),
    budgetUsedPct: budget,
    resilientByDesign: s.noImpact,
    minAvailability: after.length ? Math.min(...after.map((k) => k.availability)) : null,
    peakP99: after.length ? Math.max(...after.map((k) => k.p99)) : null,
  };
}

export interface IncidentSummary {
  seed: number;
  eventId: ChaosEventId;
  targetLabel: string | null;
  grade: IncidentGrade;
  ttdS: number | null;
  ttaS: number | null;
  ttmS: number | null;
  failedRequests: number;
  budgetUsedPct: number;
  minAvailability: number | null;
  peakP99: number | null;
  durationS: number;
}

export function summarizeIncident(s: IncidentState): IncidentSummary {
  const g = gradeIncident(s);
  return {
    seed: s.scenario.seed,
    eventId: s.scenario.eventId,
    targetLabel: s.scenario.targetLabel,
    grade: g.grade,
    ttdS: g.ttdS,
    ttaS: g.ttaS,
    ttmS: g.ttmS,
    failedRequests: g.failedRequests,
    budgetUsedPct: g.budgetUsedPct,
    minAvailability: g.minAvailability,
    peakP99: g.peakP99,
    durationS: Math.max(0, Math.min(s.t, s.scenario.endAt) - s.scenario.onsetAt),
  };
}
