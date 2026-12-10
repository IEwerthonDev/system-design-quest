import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { evaluateStructuralRubric } from '../judge/evaluate-structural-rubric';
import { MISSION_FIXTURES } from '../missions/fichas';
import { runeAvailableIn } from '../missions/rune-unlocks';
import { SANDBOX_PROBLEM_ID } from '../schema/normalize-graph';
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

  describe('só onde o jogador já tem o Outbox Relay', () => {
    it('a runa está aberta na D1, no Laboratório e sem problema; fechada antes da D1 e nos arquivados', () => {
      expect(runeAvailableIn('outbox_relay', 'delivery-app')).toBe(true);
      expect(runeAvailableIn('outbox_relay', SANDBOX_PROBLEM_ID)).toBe(true);
      expect(runeAvailableIn('outbox_relay')).toBe(true);
      for (const id of ['url-shortener', 'rate-limiter', 'chat-system', 'news-feed', 'pastebin']) expect(runeAvailableIn('outbox_relay', id), id).toBe(false);
    });

    it('o motor não nomeia dual write nas missões antes da D1', () => {
      const g = orders('direct');
      expect(analyzeTopology(g, undefined, { problemId: 'news-feed' }).some((f) => f.code === 'DUAL_WRITE')).toBe(false);
      expect(analyzeTopology(g, undefined, { problemId: 'delivery-app' }).some((f) => f.code === 'DUAL_WRITE')).toBe(true);
      expect(analyzeTopology(g, undefined, { problemId: SANDBOX_PROBLEM_ID }).some((f) => f.code === 'DUAL_WRITE')).toBe(true);
    });

    it('os ótimos de F2, M1 e M2 saem sem DUAL_WRITE no juiz; a D1 com dual write o recebe', () => {
      for (const id of ['rate-limiter', 'chat-system', 'news-feed']) {
        const r = evaluateStructuralRubric({ problem: getProblem(id)!, graph: MISSION_FIXTURES[`${id}/great`]!, locale: 'pt-BR' });
        expect(r.codes, id).not.toContain('DUAL_WRITE');
      }
      const d1 = evaluateStructuralRubric({ problem: getProblem('delivery-app')!, graph: MISSION_FIXTURES['delivery-app/ok']!, locale: 'pt-BR' });
      expect(d1.codes).toContain('DUAL_WRITE');
    });
  });
});
