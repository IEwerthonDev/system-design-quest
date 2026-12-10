import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { evaluateStructuralRubric } from '../judge/evaluate-structural-rubric';
import { MISSION_FIXTURES } from '../missions/fichas';
import { getProblem } from '../problems';
import { analyzeTopology } from './analyze-topology';

const node = (id: string, type: ComponentType, replicas = 2): ComponentNode => ({ id, type, label: id, replicas, position: { x: 0, y: 0 } });
const edge = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, direction: 'forward' as const });

function orders(publish: 'direct' | 'relay', readRatio = 40): ArchitectureGraph {
  const nodes = [node('c', 'client_web', 1), node('svc', 'microservice'), node('db', 'sql_db'), node('q', 'kafka'), node('w', 'worker')];
  const edges = [edge('c', 'svc'), edge('svc', 'db'), edge('q', 'w')];
  if (publish === 'direct') edges.push(edge('svc', 'q'));
  else {
    nodes.push(node('relay', 'outbox_relay'));
    edges.push(edge('db', 'relay'), edge('relay', 'q'));
  }
  return { nodes, edges, simulation: { running: false, speed: 1, traffic: 1, rps: 1_000, readRatio } };
}

const dualWrites = (g: ArchitectureGraph) => analyzeTopology(g).filter((f) => f.code === 'DUAL_WRITE');

describe('DUAL_WRITE (AD-138)', () => {
  it('dispara quando o serviço grava no banco e publica na fila ele mesmo, apontando serviço e fila', () => {
    const found = dualWrites(orders('direct'));
    expect(found).toHaveLength(1);
    expect(found[0]!.severity).toBe('minor');
    expect(found[0]!.nodeIds).toEqual(['svc', 'q']);
    expect(found[0]!.reasonPt.length).toBeGreaterThan(10);
    expect(found[0]!.reasonEn.length).toBeGreaterThan(10);
  });

  it('some quando o serviço só grava no banco e o Outbox Relay publica', () => {
    expect(dualWrites(orders('relay'))).toEqual([]);
  });

  it('sem escrita nenhuma (só leitura) não há dual write', () => {
    expect(dualWrites(orders('direct', 100))).toEqual([]);
  });

  it('um worker que grava e publica também cai no achado', () => {
    const g = orders('relay');
    g.nodes.push(node('ledger', 'sql_db'), node('q2', 'message_queue'));
    g.edges.push(edge('w', 'ledger'), edge('w', 'q2'));
    expect(dualWrites(g).map((f) => f.nodeIds[0])).toEqual(['w']);
  });

  it('é aviso: o código aparece no juiz sem tirar ponto da nota', () => {
    const problem = getProblem('delivery-app')!;
    const great = MISSION_FIXTURES['delivery-app/great']!;
    const withRelay = structuredClone(great);
    withRelay.nodes.push(node('relay', 'outbox_relay'));
    withRelay.edges = [...withRelay.edges.filter((x) => !(x.from === 'assign' && x.to === 'events')), edge('orders', 'relay'), edge('relay', 'events')];
    const dual = evaluateStructuralRubric({ problem, graph: great, locale: 'pt-BR' });
    const outbox = evaluateStructuralRubric({ problem, graph: withRelay, locale: 'pt-BR' });
    expect(dual.codes).toContain('DUAL_WRITE');
    expect(outbox.codes).not.toContain('DUAL_WRITE');
    expect(dual.scoreBeforeBudget).toBe(outbox.scoreBeforeBudget);
    expect([...dual.blockers, ...dual.majors].map((i) => i.code)).not.toContain('DUAL_WRITE');
  });
});
