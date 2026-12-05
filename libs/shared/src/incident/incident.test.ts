import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import {
  acknowledgeIncident,
  createScenario,
  gradeIncident,
  recordAction,
  startIncident,
  stepIncident,
  type IncidentState,
} from './incident';
import { diffGraphs } from './diff-graphs';
import { emptyPostmortem, gradePostmortem, mentionsRootCause } from './postmortem-rubric';

const n = (id: string, type: ComponentNode['type'], extra: Partial<ComponentNode> = {}): ComponentNode =>
  ({ id, type, label: id, replicas: 1, position: { x: 0, y: 0 }, ...extra }) as ComponentNode;
const e = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, direction: 'forward' as const });

function design(appReplicas: number): ArchitectureGraph {
  return {
    nodes: [n('client', 'client_web'), n('lb', 'load_balancer', { replicas: 2 }), n('app', 'app_server', { label: 'App Server', replicas: appReplicas }), n('db', 'sql_db', { label: 'Postgres', replicas: 2 })],
    edges: [e('client', 'lb'), e('lb', 'app'), e('app', 'db')],
    simulation: { running: true, speed: 1, traffic: 1, readRatio: 90 },
  };
}
const slo = { availabilityTarget: 99.9 };

describe('incident engine (F4)', () => {
  it('AC1: seed 42 always gives the same event and target', () => {
    const a = createScenario(design(1), { seed: 42, slo });
    const b = createScenario(design(1), { seed: 42, slo });
    expect(a).toEqual(b);
    expect({ eventId: a.eventId, targetNodeId: a.targetNodeId }).toMatchSnapshot();
  });

  it('AC2: calm before onset, chaos from onset, ended after endAt', () => {
    const g = design(3);
    const sc = createScenario(g, { seed: 1, eventId: 'instance_crash', targetNodeId: 'app', slo, onsetAt: 10, durationS: 20 });
    let s = startIncident(sc);
    s = stepIncident(s, g, 9);
    expect(s.status).toBe('calm');
    expect(s.timeline).toEqual([]);
    s = stepIncident(s, g, 1);
    expect(s.t).toBe(10);
    expect(s.timeline[0]).toMatchObject({ t: 10, kind: 'incident' });
    s = stepIncident(s, g, 30);
    expect(s.status).toBe('ended');
    expect(s.t).toBe(30);
    expect(s.timeline.at(-1)).toMatchObject({ kind: 'end', t: 30 });
  });

  it('AC3: one app replica + instance crash → alert at the first tick after onset', () => {
    const g = design(1);
    const sc = createScenario(g, { seed: 7, eventId: 'instance_crash', targetNodeId: 'app', slo });
    const s = stepIncident(startIncident(sc), g, sc.onsetAt);
    expect(s.alertAt).toBe(sc.onsetAt);
    expect(s.timeline.find((x) => x.kind === 'alert')).toMatchObject({ t: sc.onsetAt, textKey: 'incident.tl.alertAvailability' });
  });

  it('AC4: raising replicas 1 → 3 is one action entry, and 5 good ticks mitigate', () => {
    const g1 = design(1);
    const sc = createScenario(g1, { seed: 7, eventId: 'instance_crash', targetNodeId: 'app', slo });
    let s = stepIncident(startIncident(sc), g1, sc.onsetAt + 4);
    const g3 = design(3);
    s = recordAction(s, g1, g3);
    const actions = s.timeline.filter((x) => x.kind === 'action');
    expect(actions).toHaveLength(1);
    expect(actions[0]!.vars).toEqual({ label: 'App Server', from: 1, to: 3 });
    const t0 = s.t;
    s = stepIncident(s, g3, 5);
    expect(s.mitigatedAt).toBe(t0 + 5);
    expect(s.status).toBe('mitigated');
  });

  it('a design that holds the SLO untouched is "no impact" and grades S by design', () => {
    const g = design(4);
    const sc = createScenario(g, { seed: 3, eventId: 'instance_crash', targetNodeId: 'app', slo });
    const s = stepIncident(startIncident(sc), g, sc.onsetAt + 20);
    expect(s.alertAt).toBeNull();
    expect(s.noImpact).toBe(true);
    expect(gradeIncident(s)).toMatchObject({ grade: 'S', resilientByDesign: true });
  });

  it('AC7: 130 ticks advance without timers in well under a second', () => {
    const g = design(1);
    const sc = createScenario(g, { seed: 9, slo });
    const t = performance.now();
    const s = stepIncident(startIncident(sc), g, 130);
    expect(s.status).toBe('ended');
    expect(performance.now() - t).toBeLessThan(1000);
  });

  it('acknowledging records TTA once', () => {
    const g = design(1);
    const sc = createScenario(g, { seed: 7, eventId: 'instance_crash', targetNodeId: 'app', slo });
    let s = stepIncident(startIncident(sc), g, sc.onsetAt + 3);
    s = acknowledgeIncident(acknowledgeIncident(s));
    expect(s.ackAt).toBe(sc.onsetAt + 3);
    expect(s.timeline.filter((x) => x.kind === 'ack')).toHaveLength(1);
  });
});

describe('gradeIncident boundaries (AC5)', () => {
  const sc = createScenario(design(1), { seed: 1, eventId: 'instance_crash', targetNodeId: 'app', slo, onsetAt: 10 });
  const fixture = (o: Partial<IncidentState>): IncidentState => ({ ...startIncident(sc), t: 100, alertAt: 10, status: 'active', ...o });
  it.each([
    ['S at 30 s and 50 % budget', { mitigatedAt: 40, errorBudgetUsedPct: 50, status: 'mitigated' as const }, 'S'],
    ['A at 31 s', { mitigatedAt: 41, errorBudgetUsedPct: 50, status: 'mitigated' as const }, 'A'],
    ['A at 30 s but 51 % budget', { mitigatedAt: 40, errorBudgetUsedPct: 51, status: 'mitigated' as const }, 'A'],
    ['A at 60 s and 100 %', { mitigatedAt: 70, errorBudgetUsedPct: 100, status: 'mitigated' as const }, 'A'],
    ['B at 61 s', { mitigatedAt: 71, errorBudgetUsedPct: 20, status: 'mitigated' as const }, 'B'],
    ['B with budget blown', { mitigatedAt: 50, errorBudgetUsedPct: 300, status: 'mitigated' as const }, 'B'],
    ['C acknowledged 20 s after the alert', { ackAt: 30 }, 'C'],
    ['D acknowledged 21 s after the alert', { ackAt: 31 }, 'D'],
    ['D never acknowledged', {}, 'D'],
  ])('%s', (_name, o, grade) => {
    expect(gradeIncident(fixture(o)).grade).toBe(grade);
  });
});

describe('diffGraphs', () => {
  it('lists added nodes, edges and config changes in the timeline words', () => {
    const a = design(1);
    const b: ArchitectureGraph = {
      ...a,
      nodes: [...a.nodes.map((x) => (x.id === 'db' ? { ...x, config: { kind: 'sql_db' as const, shardCount: 1, partitioningStrategy: 'hash' as const, keySkew: 0, accessPattern: 'read_write' as const, topologyRole: 'replica' as const, replicationFactor: 1, consistency: 'strong' as const } } : x)), n('cache', 'cache_redis', { label: 'Redis' })],
      edges: [...a.edges, e('app', 'cache')],
    };
    const changes = diffGraphs(a, b);
    expect(changes).toContainEqual({ kind: 'node_added', label: 'Redis', type: 'cache_redis' });
    expect(changes).toContainEqual({ kind: 'edge_added', from: 'App Server', to: 'Redis' });
    expect(changes.some((c) => c.kind === 'config' && c.label === 'Postgres' && c.field === 'topologyRole' && c.to === 'replica')).toBe(true);
    expect(diffGraphs(a, a)).toEqual([]);
  });
});

describe('postmortem rubric (AC8)', () => {
  const ctx = { eventId: 'instance_crash' as const, targetLabel: 'App Server', findingCodes: ['SPOF' as const] };
  it.each([
    ['the target label', 'O App Server ficou sem folga'],
    ['the PT event keyword', 'Uma queda de instância derrubou metade da capacidade'],
    ['the EN event keyword', 'An instance crash took half the capacity'],
  ])('25/25 on root cause when it names %s', (_n, text) => {
    expect(mentionsRootCause(text, ctx)).toBe(true);
    expect(gradePostmortem({ ...emptyPostmortem(), rootCause: text }, ctx).items.find((i) => i.id === 'rootCause')!.points).toBe(25);
  });

  it('0 on root cause otherwise', () => {
    expect(gradePostmortem({ ...emptyPostmortem(), rootCause: 'Aconteceu alguma coisa estranha' }, ctx).items.find((i) => i.id === 'rootCause')!.points).toBe(0);
  });

  it('a complete blameless postmortem scores 100 (S); blaming a person costs 10', () => {
    const draft = {
      summary: 'Uma réplica do App Server caiu e a disponibilidade ficou abaixo do SLO por 40 segundos.',
      impact: 'Disponibilidade mínima 97,8%; 7.420 requisições com erro.',
      timelineNotes: '',
      rootCause: 'Queda de instância no App Server com só duas réplicas.',
      worked: 'O alerta veio no primeiro segundo.',
      didNotWork: 'Faltava folga.',
      actions: [
        { type: 'prevent' as const, text: 'Manter 3 réplicas do App Server em zonas diferentes' },
        { type: 'detect' as const, text: 'Alerta de disponibilidade por 1 minuto' },
      ],
      lessons: 'N+1 não basta com pico.',
    };
    expect(gradePostmortem(draft, ctx)).toMatchObject({ score: 100, grade: 'S' });
    const blamed = gradePostmortem({ ...draft, lessons: 'A culpa foi do dev de plantão.' }, ctx);
    expect(blamed.score).toBe(90);
  });
});
