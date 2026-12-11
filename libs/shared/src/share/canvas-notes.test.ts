import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import { evaluateSimulation } from '../simulation/evaluate-simulation';
import { evaluateStructuralRubric } from '../judge/evaluate-structural-rubric';
import { getProblem } from '../problems';
import { SANDBOX_PROBLEM_ID } from '../schema/normalize-graph';
import {
  CANVAS_NOTES_MAX,
  CANVAS_NOTE_MAX_CHARS,
  NOTE_CARD,
  detachNotesFromNode,
  layoutCanvasNotes,
  normalizeCanvasNotes,
  notePlainText,
  parseCanvasNotes,
  parseNoteInline,
  parseNoteMarkdown,
  safeNoteHref,
  type CanvasNote,
} from './canvas-notes';
import { parseSharePublish } from './shared-design';
import poe2Notes from './fixtures/poe2-notas.json';
import poe2Today from './fixtures/poe2-hoje.json';
import poe2V1 from './fixtures/poe2-1.0.json';

const graph: ArchitectureGraph = {
  nodes: [
    { id: 'c', type: 'client_web', label: 'Usuários', position: { x: 0, y: 0 } },
    { id: 'a', type: 'app_server', label: 'App', position: { x: 300, y: 0 } },
  ],
  edges: [{ id: 'e1', from: 'c', to: 'a', direction: 'forward' }],
};

describe('parseCanvasNotes', () => {
  it('accepts the PoE 2 notes as written (free anchors without x/y included)', () => {
    for (const [key, g] of [['poe2-hoje', poe2Today], ['poe2-1.0', poe2V1]] as const) {
      const raw = (poe2Notes as Record<string, unknown[]>)[key];
      const parsed = parseCanvasNotes(raw, g as unknown as ArchitectureGraph);
      expect(parsed.ok, key).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.notes).toHaveLength(raw!.length);
      expect(parsed.notes.map((n) => n.id)).toEqual(raw!.map((n) => (n as { id: string }).id));
      /* nenhuma âncora do conteúdo pronto é órfã */
      expect(parsed.notes.map((n) => n.anchor)).toEqual(raw!.map((n) => (n as { anchor: unknown }).anchor));
    }
  });

  it('refuses what is not a list, too many notes, too long a note, a bad anchor and over 16 KB', () => {
    expect(parseCanvasNotes({ a: 1 }).ok).toBe(false);
    expect(parseCanvasNotes(Array.from({ length: CANVAS_NOTES_MAX + 1 }, (_, i) => ({ text: `n${i}` }))).ok).toBe(false);
    expect(parseCanvasNotes(Array.from({ length: CANVAS_NOTES_MAX }, (_, i) => ({ text: `n${i}` }))).ok).toBe(true);
    expect(parseCanvasNotes([{ text: 'x'.repeat(CANVAS_NOTE_MAX_CHARS + 1) }]).ok).toBe(false);
    expect(parseCanvasNotes([{ text: 'x'.repeat(CANVAS_NOTE_MAX_CHARS) }]).ok).toBe(true);
    expect(parseCanvasNotes([{ text: 'x', anchor: { kind: 'weird' } }]).ok).toBe(false);
    expect(parseCanvasNotes([{ text: 'x', anchor: { kind: 'free', x: Number.NaN, y: 1 } }]).ok).toBe(false);
    expect(parseCanvasNotes([{ text: 'x', anchor: { kind: 'node' } }]).ok).toBe(false);
    const big = Array.from({ length: 15 }, (_, i) => ({ id: `n${i}`, text: 'é'.repeat(CANVAS_NOTE_MAX_CHARS) }));
    expect(parseCanvasNotes(big).ok).toBe(false);
  });

  it('turns orphan anchors into free notes, makes ids unique and drops empty notes', () => {
    const parsed = parseCanvasNotes(
      [
        { id: 'x', anchor: { kind: 'node', id: 'gone', dx: 5, dy: 5 }, text: 'órfã de peça' },
        { id: 'x', anchor: { kind: 'edge', id: 'nope' }, text: 'órfã de conexão' },
        { anchor: { kind: 'edge', id: 'e1' }, text: 'na conexão' },
        { id: 'y', text: '   ' },
        { id: 'z', anchor: { kind: 'free', x: 10 }, text: 'só um eixo' },
      ],
      graph,
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.notes).toEqual([
      { id: 'x', anchor: { kind: 'free' }, text: 'órfã de peça' },
      { id: 'x-2', anchor: { kind: 'free' }, text: 'órfã de conexão' },
      { id: 'n3', anchor: { kind: 'edge', id: 'e1' }, text: 'na conexão' },
      { id: 'z', anchor: { kind: 'free' }, text: 'só um eixo' },
    ]);
    expect(normalizeCanvasNotes('lixo')).toEqual([]);
  });

  it('detaches notes from a deleted piece where they were', () => {
    const notes: CanvasNote[] = [
      { id: 'a', anchor: { kind: 'node', id: 'c' }, text: 'a' },
      { id: 'b', anchor: { kind: 'edge', id: 'e1' }, text: 'b' },
      { id: 'c', anchor: { kind: 'node', id: 'a' }, text: 'c' },
    ];
    const out = detachNotesFromNode(notes, 'c', ['e1'], { x: 100, y: 50 });
    expect(out[0]!.anchor).toEqual({ kind: 'free', x: 320, y: 50 });
    expect(out[1]!.anchor.kind).toBe('free');
    expect(out[2]).toBe(notes[2]);
  });
});

describe('note markdown', () => {
  it('parses bold, lists, code and http(s) links', () => {
    const blocks = parseNoteMarkdown('**Como ler:** três caminhos\nsegunda linha\n\n- item [fórum](https://example.com/a?b=1) fim\n- `<cidade>.login`');
    expect(blocks).toEqual([
      {
        type: 'paragraph',
        inline: [
          { type: 'text', text: 'Como ler:', bold: true },
          { type: 'text', text: ' três caminhos' },
          { type: 'br' },
          { type: 'text', text: 'segunda linha' },
        ],
      },
      {
        type: 'list',
        items: [
          [
            { type: 'text', text: 'item ' },
            { type: 'link', text: 'fórum', href: 'https://example.com/a?b=1' },
            { type: 'text', text: ' fim' },
          ],
          [{ type: 'code', text: '<cidade>.login' }],
        ],
      },
    ]);
  });

  it('keeps HTML, javascript: links and stray markers as plain text', () => {
    expect(parseNoteInline('<script>alert(1)</script>')).toEqual([{ type: 'text', text: '<script>alert(1)</script>' }]);
    expect(parseNoteInline('[x](javascript:alert(1))')).toEqual([{ type: 'text', text: '[x](javascript:alert(1))' }]);
    expect(parseNoteInline('[x](data:text/html,hi)')).toEqual([{ type: 'text', text: '[x](data:text/html,hi)' }]);
    expect(parseNoteInline('[OFICIAL] dado ** solto')).toEqual([{ type: 'text', text: '[OFICIAL] dado ** solto' }]);
    expect(parseNoteInline('<img src=x onerror=alert(1)>**b**')).toEqual([
      { type: 'text', text: '<img src=x onerror=alert(1)>' },
      { type: 'text', text: 'b', bold: true },
    ]);
    expect(safeNoteHref('JAVASCRIPT:alert(1)')).toBeNull();
    expect(safeNoteHref('http://ok.dev/x')).toBe('http://ok.dev/x');
  });

  it('renders every PoE 2 note without losing text', () => {
    for (const list of Object.values(poe2Notes as Record<string, CanvasNote[]>)) {
      for (const note of list) {
        const plain = notePlainText(note.text);
        expect(plain.length).toBeGreaterThan(20);
        expect(plain).not.toContain('**');
        expect(plain).not.toContain('](http');
      }
    }
  });
});

describe('layoutCanvasNotes', () => {
  it('puts node notes beside the piece, edge notes at the midpoint and free notes without x/y in a column left of the drawing', () => {
    const boxes = new Map([
      ['c', { x: 0, y: 100, w: 200, h: 120 }],
      ['a', { x: 400, y: 100, w: 200, h: 120 }],
    ]);
    const mids = new Map([['e1', { x: 300, y: 160 }]]);
    const notes: CanvasNote[] = [
      { id: 'f1', anchor: { kind: 'free' }, text: '1' },
      { id: 'n', anchor: { kind: 'node', id: 'a' }, text: '2' },
      { id: 'nd', anchor: { kind: 'node', id: 'a', dx: 10, dy: -50 }, text: '3' },
      { id: 'e', anchor: { kind: 'edge', id: 'e1' }, text: '4' },
      { id: 'f2', anchor: { kind: 'free' }, text: '5' },
      { id: 'fx', anchor: { kind: 'free', x: 900, y: 40 }, text: '6' },
    ];
    const at = layoutCanvasNotes(notes, boxes, mids);
    expect(at.get('n')).toEqual({ x: 400, y: 100 - NOTE_CARD.h - 16, auto: false });
    expect(at.get('nd')).toEqual({ x: 410, y: 50, auto: false });
    expect(at.get('e')).toEqual({ x: 300 - NOTE_CARD.w / 2, y: 240, auto: false });
    expect(at.get('fx')).toEqual({ x: 900, y: 40, auto: false });
    const f1 = at.get('f1')!;
    const f2 = at.get('f2')!;
    expect(f1.auto && f2.auto).toBe(true);
    expect(f1.x + NOTE_CARD.w).toBeLessThan(0);
    expect(f2.x).toBe(f1.x);
    expect(f2.y - f1.y).toBe(NOTE_CARD.h + NOTE_CARD.gap);
    /* fluxo vertical (celular em pé): a nota da peça vai à direita */
    const swap = (p: { x: number; y: number }) => ({ x: p.y, y: p.x });
    expect(layoutCanvasNotes([notes[1]!], boxes, mids, swap).get('n')).toEqual({ x: 620, y: 90, auto: false });
  });

  it('notas da mesma conexão abrem em leque: alternam de lado e a terceira fica a uma fileira do ponto médio', () => {
    const mids = new Map([['e1', { x: 300, y: 160 }]]);
    const notes: CanvasNote[] = [1, 2, 3, 4].map((i) => ({ id: `e${i}`, anchor: { kind: 'edge', id: 'e1' }, text: String(i) }));
    const step = NOTE_CARD.h + NOTE_CARD.gap;
    const at = layoutCanvasNotes(notes, new Map(), mids);
    const [a, b, c, d] = notes.map((n) => at.get(n.id)!);
    expect(a!.y).toBeGreaterThan(160);
    expect(b!.y + NOTE_CARD.h).toBeLessThan(160);
    expect(c!.y).toBe(a!.y + step);
    expect(d!.y).toBe(b!.y - step);
    /* nenhuma cobre a outra */
    const all = [a!, b!, c!, d!];
    for (let i = 0; i < all.length; i += 1)
      for (let j = i + 1; j < all.length; j += 1) expect(Math.abs(all[i]!.y - all[j]!.y)).toBeGreaterThanOrEqual(NOTE_CARD.h);
    /* a mais longe fica a no máximo 80 + h + passo do ponto médio (antes eram 80 + 2 passos) */
    expect(Math.max(...all.map((p) => Math.abs(p.y + NOTE_CARD.h / 2 - 160)))).toBeLessThanOrEqual(80 + NOTE_CARD.h / 2 + step);
    /* fluxo vertical: direita, esquerda, direita uma fileira abaixo */
    const swap = (p: { x: number; y: number }) => ({ x: p.y, y: p.x });
    const v = layoutCanvasNotes(notes.slice(0, 3), new Map(), new Map([['e1', { x: 160, y: 300 }]]), swap);
    expect(v.get('e1')!.x).toBeGreaterThan(160);
    expect(v.get('e2')!.x + NOTE_CARD.w).toBeLessThan(160);
    expect(v.get('e3')!.y).toBe(v.get('e1')!.y + step);
  });
});

describe('notes stay out of the simulation and the judge', () => {
  it('a design with notes has the same graph, simulation and structural verdict as without', () => {
    const g = poe2V1 as unknown as ArchitectureGraph;
    const notes = (poe2Notes as Record<string, unknown[]>)['poe2-1.0'];
    const withNotes = parseSharePublish({ v: 1, problemId: SANDBOX_PROBLEM_ID, graph: g, notes });
    const without = parseSharePublish({ v: 1, problemId: SANDBOX_PROBLEM_ID, graph: g });
    expect(withNotes.ok && without.ok).toBe(true);
    if (!withNotes.ok || !without.ok) return;
    expect(withNotes.design.notes).toHaveLength(12);
    expect(withNotes.design.graph).toEqual(without.design.graph);
    expect(evaluateSimulation(withNotes.design.graph)).toEqual(evaluateSimulation(without.design.graph));
    const problem = getProblem('url-shortener')!;
    expect(evaluateStructuralRubric({ problem, graph: withNotes.design.graph, locale: 'pt-BR' })).toEqual(
      evaluateStructuralRubric({ problem, graph: without.design.graph, locale: 'pt-BR' }),
    );
  });
});
