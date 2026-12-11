import type { ArchitectureGraph } from '../schema/architecture-graph';

/**
 * Notas do canvas (AD-126): cartões de texto curto soltos no desenho ou presos a uma peça/conexão.
 * Não fazem parte do `ArchitectureGraph`: a simulação e o juiz nunca as veem. A ordem da lista é a do tour.
 */
export type CanvasNoteAnchor =
  | { kind: 'free'; x?: number; y?: number }
  | { kind: 'node'; id: string; dx?: number; dy?: number }
  | { kind: 'edge'; id: string };

export interface CanvasNote {
  id: string;
  anchor: CanvasNoteAnchor;
  text: string;
}

export const CANVAS_NOTES_MAX = 40;
export const CANVAS_NOTE_MAX_CHARS = 1200;
export const CANVAS_NOTES_MAX_BYTES = 16 * 1024;
export const CANVAS_NOTE_ID_MAX = 64;
/** Coordenadas fora disto são lixo (o canvas nunca chega perto). */
const COORD_LIMIT = 1_000_000;

export type CanvasNotesParse = { ok: true; notes: CanvasNote[] } | { ok: false; error: string };

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

function finiteOrUndefined(value: unknown): number | undefined | null {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > COORD_LIMIT) return null;
  return Math.round(value * 10) / 10;
}

/** Tira caracteres de controle (menos quebra de linha e tab) e normaliza `\r\n`. */
export function cleanNoteText(raw: string): string {
  return Array.from(raw.replace(/\r\n?/g, '\n'), (ch) => {
    const code = ch.charCodeAt(0);
    if (ch === '\n') return ch;
    if (ch === '\t') return ' ';
    return code < 32 || code === 127 ? '' : ch;
  }).join('');
}

function parseAnchor(raw: unknown): CanvasNoteAnchor | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const a = raw as Record<string, unknown>;
  if (a.kind === 'free') {
    const x = finiteOrUndefined(a.x);
    const y = finiteOrUndefined(a.y);
    if (x === null || y === null) return null;
    /* posição só vale com os dois eixos; um só vira posição automática */
    return x !== undefined && y !== undefined ? { kind: 'free', x, y } : { kind: 'free' };
  }
  if (a.kind === 'node' || a.kind === 'edge') {
    if (typeof a.id !== 'string' || a.id.length === 0 || a.id.length > 128) return null;
    if (a.kind === 'edge') return { kind: 'edge', id: a.id };
    const dx = finiteOrUndefined(a.dx);
    const dy = finiteOrUndefined(a.dy);
    if (dx === null || dy === null) return null;
    return dx !== undefined && dy !== undefined ? { kind: 'node', id: a.id, dx, dy } : { kind: 'node', id: a.id };
  }
  return null;
}

function uniqueId(base: string, taken: Set<string>): string {
  let id = base;
  for (let i = 2; taken.has(id); i += 1) id = `${base.slice(0, CANVAS_NOTE_ID_MAX - 4)}-${i}`;
  return id;
}

/**
 * Valida e normaliza a lista de notas. Recusa (erro) o que não é lista, passa de 40 notas, nota com mais de
 * 1200 caracteres, âncora malformada ou total acima de 16 KB. Normaliza: ids repetidos ganham sufixo, id
 * ausente vira `n<i>`, nota vazia some e, com o grafo, âncora para peça/conexão que não existe vira nota solta
 * sem posição (o canvas a coloca na coluna automática à esquerda do desenho).
 */
export function parseCanvasNotes(raw: unknown, graph?: Pick<ArchitectureGraph, 'nodes' | 'edges'>): CanvasNotesParse {
  if (raw === undefined || raw === null) return { ok: true, notes: [] };
  if (!Array.isArray(raw)) return { ok: false, error: 'notes must be a list' };
  if (raw.length > CANVAS_NOTES_MAX) return { ok: false, error: `notes: at most ${CANVAS_NOTES_MAX}` };
  const nodeIds = graph ? new Set(graph.nodes.map((n) => n.id)) : null;
  const edgeIds = graph ? new Set(graph.edges.map((e) => e.id)) : null;
  const taken = new Set<string>();
  const notes: CanvasNote[] = [];
  for (const [i, item] of raw.entries()) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return { ok: false, error: 'note must be an object' };
    const n = item as Record<string, unknown>;
    if (typeof n.text !== 'string') return { ok: false, error: 'note text must be a string' };
    const text = cleanNoteText(n.text);
    if (text.length > CANVAS_NOTE_MAX_CHARS) return { ok: false, error: `note text up to ${CANVAS_NOTE_MAX_CHARS} characters` };
    let anchor = parseAnchor(n.anchor ?? { kind: 'free' });
    if (!anchor) return { ok: false, error: 'invalid note anchor' };
    if (text.trim().length === 0) continue;
    if (anchor.kind === 'node' && nodeIds && !nodeIds.has(anchor.id)) anchor = { kind: 'free' };
    if (anchor.kind === 'edge' && edgeIds && !edgeIds.has(anchor.id)) anchor = { kind: 'free' };
    const rawId = typeof n.id === 'string' ? n.id.trim().slice(0, CANVAS_NOTE_ID_MAX) : '';
    const id = uniqueId(rawId || `n${i + 1}`, taken);
    taken.add(id);
    notes.push({ id, anchor, text });
  }
  if (utf8Bytes(JSON.stringify(notes)) > CANVAS_NOTES_MAX_BYTES) return { ok: false, error: `notes up to ${CANVAS_NOTES_MAX_BYTES} bytes` };
  return { ok: true, notes };
}

/** Versão tolerante (dados locais, desenho lido do KV): o que não passa vira lista vazia. */
export function normalizeCanvasNotes(raw: unknown, graph?: Pick<ArchitectureGraph, 'nodes' | 'edges'>): CanvasNote[] {
  const parsed = parseCanvasNotes(raw, graph);
  return parsed.ok ? parsed.notes : [];
}

/**
 * Antes de apagar uma peça: as notas presas a ela (ou a uma conexão dela) viram notas soltas onde estavam,
 * para o texto não sumir. `at` dá a posição (no modelo) da peça apagada.
 */
export function detachNotesFromNode(
  notes: readonly CanvasNote[],
  nodeId: string,
  edgeIds: readonly string[],
  at: { x: number; y: number },
): CanvasNote[] {
  const edges = new Set(edgeIds);
  return notes.map((note) => {
    const a = note.anchor;
    if (a.kind === 'node' && a.id === nodeId) return { ...note, anchor: { kind: 'free', x: at.x + (a.dx ?? 220), y: at.y + (a.dy ?? 0) } };
    if (a.kind === 'edge' && edges.has(a.id)) return { ...note, anchor: { kind: 'free', x: at.x, y: at.y - 80 } };
    return note;
  });
}

/* ── markdown mínimo ── */

export type NoteInline =
  | { type: 'text'; text: string; bold?: boolean }
  | { type: 'code'; text: string }
  | { type: 'link'; text: string; href: string; bold?: boolean }
  | { type: 'br' };

export type NoteBlock = { type: 'paragraph'; inline: NoteInline[] } | { type: 'list'; items: NoteInline[][] };

const LINK = /^\[([^\]\n]{1,300})\]\(([^()\s]{1,2000})\)/;

/** Só http/https; o resto (javascript:, data:, relativo) não vira link. */
export function safeNoteHref(raw: string): string | null {
  if (!/^https?:\/\//i.test(raw)) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function pushText(out: NoteInline[], text: string, bold: boolean): void {
  if (!text) return;
  const last = out[out.length - 1];
  if (last && last.type === 'text' && Boolean(last.bold) === bold) {
    last.text += text;
    return;
  }
  out.push(bold ? { type: 'text', text, bold: true } : { type: 'text', text });
}

/** Uma linha: `**negrito**`, `` `código` `` e `[texto](https://…)`. Tudo o mais é texto puro. */
export function parseNoteInline(line: string): NoteInline[] {
  const out: NoteInline[] = [];
  /* `**` sem par fecha nada: conta os pares antes para não deixar negrito aberto */
  let boldMarks = (line.match(/\*\*/g) ?? []).length;
  let bold = false;
  let i = 0;
  let buffer = '';
  const flush = (): void => {
    pushText(out, buffer, bold);
    buffer = '';
  };
  while (i < line.length) {
    if (line.startsWith('**', i) && (bold || boldMarks >= 2)) {
      flush();
      bold = !bold;
      boldMarks -= 1;
      i += 2;
      continue;
    }
    const ch = line[i]!;
    if (ch === '`') {
      const end = line.indexOf('`', i + 1);
      if (end > i + 1) {
        flush();
        out.push({ type: 'code', text: line.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (ch === '[') {
      const m = LINK.exec(line.slice(i));
      const href = m ? safeNoteHref(m[2]!) : null;
      if (m && href) {
        flush();
        const label = m[1]!.replace(/\*\*/g, '');
        out.push(bold ? { type: 'link', text: label, href, bold: true } : { type: 'link', text: label, href });
        i += m[0].length;
        continue;
      }
    }
    buffer += ch;
    i += 1;
  }
  flush();
  return out;
}

/**
 * Markdown mínimo da nota em blocos: parágrafos (linhas em sequência, com quebra) e listas `- `.
 * Linha em branco separa parágrafos. Nada vira HTML: quem desenha monta os nós com textContent.
 */
export function parseNoteMarkdown(text: string): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  let paragraph: NoteInline[] | null = null;
  let list: NoteInline[][] | null = null;
  for (const rawLine of cleanNoteText(text).split('\n')) {
    const line = rawLine.trimEnd();
    if (line.trim() === '') {
      paragraph = null;
      list = null;
      continue;
    }
    const item = /^\s*[-*]\s+(.*)$/.exec(line);
    if (item) {
      paragraph = null;
      if (!list) {
        list = [];
        blocks.push({ type: 'list', items: list });
      }
      list.push(parseNoteInline(item[1]!));
      continue;
    }
    list = null;
    if (paragraph) paragraph.push({ type: 'br' }, ...parseNoteInline(line.trim()));
    else {
      paragraph = parseNoteInline(line.trim());
      blocks.push({ type: 'paragraph', inline: paragraph });
    }
  }
  return blocks;
}

/** Texto puro da nota (leitores de tela, resumo do marcador). */
export function notePlainText(text: string): string {
  return parseNoteMarkdown(text)
    .map((b) => (b.type === 'paragraph' ? [b.inline] : b.items).map((inl) => inl.map((x) => (x.type === 'br' ? ' ' : x.text)).join('')).join(' '))
    .join(' ');
}

/* ── posição ── */

export interface NoteBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Tamanho do cartão de nota no canvas (coordenadas do mundo). */
export const NOTE_CARD = { w: 260, h: 180, gap: 24 } as const;

/**
 * Onde cada nota fica no mundo do canvas (canto de cima à esquerda do cartão). `nodeBoxes` e `edgeMids` vêm já
 * no sistema de coordenadas do desenho na tela. Nota presa à peça sem dx/dy fica em cima dela (fluxo
 * horizontal) ou à direita (vertical); nota de conexão fica junto do ponto médio; nota solta sem x/y entra na coluna automática à esquerda do desenho,
 * empilhada na ordem da lista.
 */
export function layoutCanvasNotes(
  notes: readonly CanvasNote[],
  nodeBoxes: ReadonlyMap<string, NoteBox>,
  edgeMids: ReadonlyMap<string, { x: number; y: number }>,
  toView: (p: { x: number; y: number }) => { x: number; y: number } = (p) => p,
): Map<string, { x: number; y: number; auto: boolean }> {
  const boxes = [...nodeBoxes.values()];
  const minX = boxes.length ? Math.min(...boxes.map((b) => b.x)) : 0;
  const minY = boxes.length ? Math.min(...boxes.map((b) => b.y)) : 0;
  const colX = minX - NOTE_CARD.w - 80;
  let stack = 0;
  /* várias notas na mesma peça/conexão (sem posição própria) empilham em vez de cair uma em cima da outra */
  const perAnchor = new Map<string, number>();
  const nth = (key: string): number => {
    const k = perAnchor.get(key) ?? 0;
    perAnchor.set(key, k + 1);
    return k;
  };
  const step = NOTE_CARD.h + NOTE_CARD.gap;
  /* fluxo horizontal: a vizinha fica à direita, então a nota da peça vai em cima; no vertical vai à direita */
  const horizontal = toView({ x: 1, y: 0 }).x === 1;
  const out = new Map<string, { x: number; y: number; auto: boolean }>();
  for (const note of notes) {
    const a = note.anchor;
    if (a.kind === 'node') {
      const box = nodeBoxes.get(a.id);
      if (box) {
        if (a.dx !== undefined && a.dy !== undefined) {
          const origin = toView({ x: 0, y: 0 });
          const d = toView({ x: a.dx, y: a.dy });
          out.set(note.id, { x: box.x + d.x - origin.x, y: box.y + d.y - origin.y, auto: false });
        } else if (horizontal) out.set(note.id, { x: box.x, y: box.y - NOTE_CARD.h - 16 - nth(`n:${a.id}`) * step, auto: false });
        else out.set(note.id, { x: box.x + box.w + 20, y: box.y - 10 + nth(`n:${a.id}`) * step, auto: false });
        continue;
      }
    } else if (a.kind === 'edge') {
      const mid = edgeMids.get(a.id);
      if (mid) {
        /* leque: as notas da mesma conexão alternam de lado (embaixo/em cima; no vertical, direita/esquerda)
           e só a partir da terceira descem uma fileira, então a pilha cresce na metade do ritmo */
        const k = nth(`e:${a.id}`);
        const far = k % 2 === 0 ? 1 : -1;
        const ring = Math.floor(k / 2);
        out.set(
          note.id,
          horizontal
            ? { x: mid.x - NOTE_CARD.w / 2, y: far > 0 ? mid.y + 80 + ring * step : mid.y - 80 - NOTE_CARD.h - ring * step, auto: false }
            : { x: far > 0 ? mid.x + 24 : mid.x - 24 - NOTE_CARD.w, y: mid.y - NOTE_CARD.h / 2 + ring * step, auto: false },
        );
        continue;
      }
    } else if (a.x !== undefined && a.y !== undefined) {
      const p = toView({ x: a.x, y: a.y });
      out.set(note.id, { x: p.x, y: p.y, auto: false });
      continue;
    }
    out.set(note.id, { x: colX, y: minY + stack * (NOTE_CARD.h + NOTE_CARD.gap), auto: true });
    stack += 1;
  }
  return out;
}
