import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import { SANDBOX_PROBLEM_ID } from '../schema/normalize-graph';
import { computeShareVerdict, parseShareVerdict, shareFindingTexts } from './share-verdict';

const at = new Date('2026-12-09T12:00:00.000Z');

/** Laboratório: cliente → API, banco solto (ninguém chega a ele) e um app com 1 réplica sob a carga. */
const lab: ArchitectureGraph = {
  nodes: [
    { id: 'c', type: 'client_web', label: 'Jogadores', position: { x: 0, y: 0 } },
    { id: 'a', type: 'app_server', label: 'API', position: { x: 300, y: 0 } },
    { id: 'db', type: 'sql_db', label: 'Banco', position: { x: 600, y: 0 } },
  ],
  edges: [{ id: 'e1', from: 'c', to: 'a', direction: 'forward' }],
} as ArchitectureGraph;

describe('veredito do link (AD-135)', () => {
  it('Laboratório: sem nota, contagem de graves e avisos, achados graves primeiro e no máximo 3', () => {
    const v = computeShareVerdict(SANDBOX_PROBLEM_ID, lab, at)!;
    expect(v.kind).toBe('lab');
    expect(v.score).toBeUndefined();
    expect(v.status).toBeUndefined();
    expect(v.seal).toBeUndefined();
    expect(v.at).toBe(at.toISOString());
    expect(v.blockers).toBeGreaterThanOrEqual(1);
    expect(v.findings.length).toBeLessThanOrEqual(3);
    expect(v.findings[0]!.severity).toBe('blocker');
    expect(v.findings.map((f) => f.code)).toContain('NO_SINK');
    expect(v.findings.find((f) => f.code === 'NO_SINK')!.nodeIds).toEqual(['c']);
    expect(v.findings.find((f) => f.code === 'UNREACHABLE')!.nodeIds).toEqual(['db']);
  });

  it('é determinístico: o mesmo desenho dá o mesmo veredito (só o horário muda)', () => {
    const a = computeShareVerdict(SANDBOX_PROBLEM_ID, lab, at)!;
    const b = computeShareVerdict(SANDBOX_PROBLEM_ID, structuredClone(lab), new Date('2027-01-01T00:00:00Z'))!;
    expect({ ...a, at: '' }).toEqual({ ...b, at: '' });
  });

  it('missão: nota 0–100, status e selo; desenho sem banco não passa nem leva selo', () => {
    const v = computeShareVerdict('url-shortener', lab, at)!;
    expect(v.kind).toBe('mission');
    expect(v.score).toBeGreaterThanOrEqual(0);
    expect(v.score).toBeLessThanOrEqual(100);
    expect(v.status).toBe('FAIL');
    expect(v.seal).toBe(false);
  });

  it('textos humanos no idioma de quem vê, sem id de regra; código desconhecido vira null', () => {
    const v = computeShareVerdict(SANDBOX_PROBLEM_ID, lab, at)!;
    const codes = [...v.findings.map((f) => f.code), 'NAO_EXISTE'];
    const pt = shareFindingTexts(SANDBOX_PROBLEM_ID, lab, codes, 'pt-BR');
    const en = shareFindingTexts(SANDBOX_PROBLEM_ID, lab, codes, 'en');
    expect(pt.at(-1)).toBeNull();
    expect(en.at(-1)).toBeNull();
    for (let i = 0; i < v.findings.length; i++) {
      expect(pt[i]?.title).toBeTruthy();
      expect(en[i]?.title).toBeTruthy();
      expect(pt[i]!.title).not.toBe(en[i]!.title);
      expect(`${pt[i]!.title} ${pt[i]!.why}`).not.toMatch(/NO_SINK|UNREACHABLE|SPOF|QUEUE_BACKLOG/);
    }
    expect(en.slice(0, -1).map((x) => x!.why).join(' ')).toMatch(/Banco/);
  });

  it('parseShareVerdict aceita o que o servidor grava e recusa lixo; ids que não existem saem', () => {
    const v = computeShareVerdict('url-shortener', lab, at)!;
    expect(parseShareVerdict(JSON.parse(JSON.stringify(v)), lab)).toEqual(v);
    expect(parseShareVerdict({ ...v, score: 101 })).toBeNull();
    expect(parseShareVerdict({ ...v, status: 'OK' })).toBeNull();
    expect(parseShareVerdict({ ...v, kind: 'other' })).toBeNull();
    expect(parseShareVerdict({ ...v, findings: [{ code: 'X', severity: 'minor', nodeIds: [] }] })).toBeNull();
    expect(parseShareVerdict('x')).toBeNull();
    const withGhost = { ...v, findings: [{ code: 'X', severity: 'major', nodeIds: ['ghost', 'a'] }] };
    expect(parseShareVerdict(withGhost, lab)!.findings[0]!.nodeIds).toEqual(['a']);
    const labV = computeShareVerdict(SANDBOX_PROBLEM_ID, lab, at)!;
    expect(parseShareVerdict(labV)).toEqual(labV);
  });
});
