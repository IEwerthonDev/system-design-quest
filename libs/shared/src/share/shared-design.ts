import { TIER_2_TYPES } from '../catalog/component-catalog';
import { getProblem } from '../problems';
import { isArchivedProblemId } from '../problems/archive';
import { normalizeGraph } from '../schema/normalize-graph';
import type { ArchitectureGraph } from '../schema/architecture-graph';

export const SHARE_MAX_NODES = 200;
export const SHARE_MAX_EDGES = 600;
export const SHARE_MAX_ID_LENGTH = 128;
export const SHARE_MAX_LABEL_LENGTH = 200;
/** Teto do corpo de `POST /api/share` (o desenho mais título e notas). */
export const SHARE_PUBLISH_MAX_BYTES = 64 * 1024;
export const SHARE_TITLE_MAX_CHARS = 80;
/** As notas do canvas são guardadas como vieram (dado opaco), só com teto de tamanho. */
export const SHARE_NOTES_MAX_BYTES = 16 * 1024;
export const SHARE_SLUG_LENGTH = 8;

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const SLUG_PATTERN = new RegExp(`^[0-9A-Za-z]{${SHARE_SLUG_LENGTH}}$`);
const KNOWN_TYPES = new Set<string>(TIER_2_TYPES);

/** Um desenho publicado: o que o link curto guarda para sempre. */
export interface SharedDesign {
  v: 1;
  problemId: string;
  graph: ArchitectureGraph;
  title?: string;
  /** Idioma de quem publicou: o da prévia (imagem e metas). */
  lang?: ShareLang;
  notes?: unknown;
}

export type ShareLang = 'pt-BR' | 'en';

export type SharePublishParse = { ok: true; design: SharedDesign } | { ok: false; error: string };

function isShortString(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= max;
}

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Só tipos do catálogo, ids únicos e arestas entre nós que existem, dentro dos tetos do link. */
export function isValidSharedGraph(graph: unknown): graph is ArchitectureGraph {
  if (!graph || typeof graph !== 'object') return false;
  const { nodes, edges } = graph as { nodes?: unknown; edges?: unknown };
  if (!Array.isArray(nodes) || !Array.isArray(edges)) return false;
  if (nodes.length > SHARE_MAX_NODES || edges.length > SHARE_MAX_EDGES) return false;
  const ids = new Set<string>();
  for (const node of nodes) {
    if (!node || typeof node !== 'object') return false;
    const { id, type, label, position } = node as Record<string, unknown>;
    if (!isShortString(id, SHARE_MAX_ID_LENGTH) || ids.has(id)) return false;
    if (typeof type !== 'string' || !KNOWN_TYPES.has(type)) return false;
    if (label != null && (typeof label !== 'string' || label.length > SHARE_MAX_LABEL_LENGTH)) return false;
    if (position != null) {
      if (typeof position !== 'object') return false;
      const { x, y } = position as Record<string, unknown>;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    }
    ids.add(id);
  }
  for (const edge of edges) {
    if (!edge || typeof edge !== 'object') return false;
    const { id, from, to } = edge as Record<string, unknown>;
    if (!isShortString(id, SHARE_MAX_ID_LENGTH)) return false;
    if (typeof from !== 'string' || typeof to !== 'string' || !ids.has(from) || !ids.has(to)) return false;
  }
  return true;
}

/** Missão que o jogo ainda abre (ou o Laboratório): link para missão arquivada não vale. */
export function isShareableProblemId(problemId: unknown): problemId is string {
  return isShortString(problemId, SHARE_MAX_ID_LENGTH) && Boolean(getProblem(problemId)) && !isArchivedProblemId(problemId);
}

function cleanTitle(raw: unknown): { ok: true; title?: string } | { ok: false } {
  if (raw == null) return { ok: true };
  if (typeof raw !== 'string') return { ok: false };
  const visible = Array.from(raw, (ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch)).join('');
  const title = visible.replace(/\s+/g, ' ').trim();
  if (title.length > SHARE_TITLE_MAX_CHARS) return { ok: false };
  return title ? { ok: true, title } : { ok: true };
}

/** Valida o corpo de `POST /api/share` e devolve o desenho normalizado, pronto para guardar. */
export function parseSharePublish(body: unknown): SharePublishParse {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'body must be an object' };
  const raw = body as Record<string, unknown>;
  if (raw.v !== 1) return { ok: false, error: 'v must be 1' };
  if (!isShareableProblemId(raw.problemId)) return { ok: false, error: 'unknown problemId' };
  if (!isValidSharedGraph(raw.graph)) return { ok: false, error: 'invalid graph' };
  const title = cleanTitle(raw.title);
  if (!title.ok) return { ok: false, error: `title must be a string up to ${SHARE_TITLE_MAX_CHARS} characters` };
  const design: SharedDesign = { v: 1, problemId: raw.problemId, graph: normalizeGraph(raw.graph) };
  if (title.title) design.title = title.title;
  if (raw.lang != null) {
    if (raw.lang !== 'pt-BR' && raw.lang !== 'en') return { ok: false, error: 'lang must be pt-BR or en' };
    design.lang = raw.lang;
  }
  if (raw.notes !== undefined && raw.notes !== null) {
    let encoded: string | undefined;
    try {
      encoded = JSON.stringify(raw.notes);
    } catch {
      return { ok: false, error: 'notes must be JSON' };
    }
    if (encoded === undefined || utf8Bytes(encoded) > SHARE_NOTES_MAX_BYTES) {
      return { ok: false, error: `notes must be JSON up to ${SHARE_NOTES_MAX_BYTES} bytes` };
    }
    design.notes = JSON.parse(encoded) as unknown;
  }
  if (utf8Bytes(JSON.stringify(design)) > SHARE_PUBLISH_MAX_BYTES) {
    return { ok: false, error: `design over ${SHARE_PUBLISH_MAX_BYTES} bytes` };
  }
  return { ok: true, design };
}

/** Confere um desenho lido do KV ou da API (mesmas regras da publicação). */
export function isSharedDesign(value: unknown): value is SharedDesign {
  return parseSharePublish(value).ok;
}

export function isShareSlug(value: unknown): value is string {
  return typeof value === 'string' && SLUG_PATTERN.test(value);
}

/**
 * Slug base62 de 8 caracteres. `randomByte` devolve 0–255; bytes ≥ 248 são descartados para que
 * cada caractere tenha a mesma chance (248 = 4 × 62).
 */
export function makeShareSlug(randomByte: () => number): string {
  let slug = '';
  while (slug.length < SHARE_SLUG_LENGTH) {
    const byte = randomByte();
    if (byte < 248) slug += BASE62[byte % 62];
  }
  return slug;
}
