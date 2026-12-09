import {
  CATEGORY_RARITY,
  componentDisplayName,
  computeShareStats,
  formatCompactNumber,
  getComponentMeta,
  getProblem,
  localizeProblem,
  percentText,
  SANDBOX_PROBLEM_ID,
  type ComponentType,
  type ShareLang,
  type SharedDesign,
  type ShareStats,
} from '@sdq/shared';
import type { FontRole } from './glyph-widths';
import { fitText, measureText } from './text-measure';

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;
const NODE_W = 200;
const NODE_H = 120;
const MARGIN = 64;
/** Teto do zoom da miniatura: um desenho de 1 ou 2 peças não vira um cartão gigante. */
const MAX_THUMB_SCALE = 2;

/** Tokens do grimório (docs/design/DESIGN.md §A.3). */
export const CARD_COLORS = {
  abyss: '#0a0810',
  crypt: '#120e18',
  stone: '#1a1522',
  bone: '#ede8f1',
  ash: '#b7aec2',
  dust: '#998fa6',
  arcane: '#c493ea',
  lineIron: '#3a3046',
  lineGold: '#6e5a33',
  ok: '#4fd69c',
  warn: '#ff9f43',
  hot: '#ff5a6e',
  rarity: { normal: '#d8d4e0', magic: '#8f9dff', rare: '#f0d264', unique: '#c8a15a' },
} as const;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CardText {
  text: string;
  x: number;
  /** Linha de base. */
  y: number;
  size: number;
  font: FontRole;
  fill: string;
  anchor: 'start' | 'end';
  /** Largura medida com as métricas da fonte embutida. */
  width: number;
}

export interface CardNode extends Box {
  stroke: string;
}

export interface CardEdge {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface ShareCardLayout {
  width: number;
  height: number;
  drawing: Box;
  nodes: CardNode[];
  edges: CardEdge[];
  texts: CardText[];
  stats: ShareStats;
}

const COPY = {
  'pt-BR': {
    fallbackTitle: 'Um desenho no Systems Grimoire',
    lab: 'Laboratório',
    pieces: (n: number, e: number) => `${n} ${n === 1 ? 'peça' : 'peças'} · ${e} ${e === 1 ? 'conexão' : 'conexões'}`,
    load: 'Carga',
    served: 'Vazão',
    latency: 'Latência p95',
    availability: 'Disponibilidade',
    empty: 'Desenho vazio',
    notes: (n: number) => `${n} ${n === 1 ? 'nota' : 'notas'}`,
  },
  en: {
    fallbackTitle: 'A design on Systems Grimoire',
    lab: 'Laboratory',
    pieces: (n: number, e: number) => `${n} ${n === 1 ? 'piece' : 'pieces'} · ${e} ${e === 1 ? 'connection' : 'connections'}`,
    load: 'Load',
    served: 'Served',
    latency: 'p95 latency',
    availability: 'Availability',
    empty: 'Empty drawing',
    notes: (n: number) => `${n} ${n === 1 ? 'note' : 'notes'}`,
  },
} as const;

function text(raw: string, x: number, y: number, size: number, font: FontRole, fill: string, maxWidth: number, anchor: CardText['anchor'] = 'start'): CardText {
  const fitted = fitText(raw, font, size, maxWidth);
  return { text: fitted, x, y, size, font, fill, anchor, width: measureText(fitted, font, size) };
}

function strokeFor(type: ComponentType): string {
  try {
    return CARD_COLORS.rarity[CATEGORY_RARITY[getComponentMeta(type).category]];
  } catch {
    return CARD_COLORS.rarity.normal;
  }
}

function availabilityColor(pct: number): string {
  if (pct >= 99.9) return CARD_COLORS.ok;
  if (pct >= 99) return CARD_COLORS.warn;
  return CARD_COLORS.hot;
}

/** Título da missão no idioma da prévia. */
export function missionTitle(problemId: string, lang: ShareLang): string {
  if (problemId === SANDBOX_PROBLEM_ID) return COPY[lang].lab;
  const problem = getProblem(problemId);
  return problem ? localizeProblem(problem, lang).title : problemId;
}

/** Título do link: o que o jogador escreveu ou um padrão no idioma. */
export function shareTitle(design: SharedDesign): string {
  return design.title ?? COPY[design.lang ?? 'pt-BR'].fallbackTitle;
}

/** Linha de descrição (metas e página): missão, peças e os números da simulação. */
export function shareDescription(design: SharedDesign, stats: ShareStats = computeShareStats(design.graph)): string {
  const lang = design.lang ?? 'pt-BR';
  const c = COPY[lang];
  const parts = [missionTitle(design.problemId, lang), c.pieces(stats.nodes, stats.edges)];
  if (stats.nodes > 0) {
    parts.push(`${c.load} ${formatCompactNumber(stats.loadRps, lang)} req/s`, `${c.latency} ${stats.p95LatencyMs} ms`);
  }
  return parts.join(' · ');
}

function layoutDrawing(design: SharedDesign, area: Box): { nodes: CardNode[]; edges: CardEdge[]; labels: CardText[] } {
  const graphNodes = design.graph.nodes;
  if (graphNodes.length === 0) return { nodes: [], edges: [], labels: [] };
  const xs = graphNodes.map((n) => n.position?.x ?? 0);
  const ys = graphNodes.map((n) => n.position?.y ?? 0);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanW = Math.max(...xs) - minX + NODE_W;
  const spanH = Math.max(...ys) - minY + NODE_H;
  /* preenche a área (com a margem da moldura) mantendo a proporção do desenho */
  const scale = Math.min(area.w / spanW, area.h / spanH, MAX_THUMB_SCALE);
  const offX = area.x + (area.w - spanW * scale) / 2;
  const offY = area.y + (area.h - spanH * scale) / 2;
  const w = NODE_W * scale;
  const h = NODE_H * scale;
  const boxes = new Map<string, CardNode>();
  const labels: CardText[] = [];
  for (const node of graphNodes) {
    const box: CardNode = {
      x: offX + ((node.position?.x ?? 0) - minX) * scale,
      y: offY + ((node.position?.y ?? 0) - minY) * scale,
      w,
      h,
      stroke: strokeFor(node.type),
    };
    boxes.set(node.id, box);
    if (w >= 70) {
      const size = Math.min(30, Math.round(h * 0.22));
      const label = text(node.label?.trim() || componentDisplayName(node.type), box.x + 10, box.y + h / 2 + size * 0.35, size, 'body', CARD_COLORS.bone, w - 20);
      if (label.text) labels.push(label);
    }
  }
  const edges: CardEdge[] = [];
  for (const edge of design.graph.edges) {
    const a = boxes.get(edge.from);
    const b = boxes.get(edge.to);
    if (!a || !b || a === b) continue;
    edges.push({ x1: a.x + w / 2, y1: a.y + h / 2, x2: b.x + w / 2, y2: b.y + h / 2 });
  }
  return { nodes: [...boxes.values()], edges, labels };
}

/**
 * A prévia 1200×630 do link: título, missão, a miniatura do desenho (peças e conexões) e os números da
 * simulação. Tudo calculado aqui (puro e determinístico); `renderCardSvg` só desenha.
 */
export function layoutShareCard(design: SharedDesign, host: string): ShareCardLayout {
  const lang = design.lang ?? 'pt-BR';
  const c = COPY[lang];
  const stats = computeShareStats(design.graph);
  const inner = CARD_WIDTH - MARGIN * 2;
  const texts: CardText[] = [
    text(shareTitle(design), MARGIN, 108, 60, 'display', CARD_COLORS.bone, inner),
    text(
      [missionTitle(design.problemId, lang), c.pieces(stats.nodes, stats.edges), ...(design.notes?.length ? [c.notes(design.notes.length)] : [])].join(' · '),
      MARGIN,
      150,
      26,
      'body',
      CARD_COLORS.ash,
      inner,
    ),
  ];
  const drawing: Box = { x: MARGIN, y: 178, w: inner, h: 290 };
  const { nodes, edges, labels } = layoutDrawing(design, drawing);
  texts.push(...labels);
  if (nodes.length === 0) {
    texts.push(text(c.empty, MARGIN + inner / 2 - measureText(c.empty, 'body', 28) / 2, drawing.y + drawing.h / 2, 28, 'body', CARD_COLORS.dust, inner));
  }
  const tiles: Array<[string, string, string]> = [
    [c.load, `${formatCompactNumber(stats.loadRps, lang)} req/s`, CARD_COLORS.bone],
    [c.served, `${formatCompactNumber(stats.servedRps, lang)} req/s`, CARD_COLORS.bone],
    [c.latency, `${stats.p95LatencyMs} ms`, CARD_COLORS.bone],
    [c.availability, percentText(stats.availabilityPct.toString().replace('.', lang === 'en' ? '.' : ','), lang), availabilityColor(stats.availabilityPct)],
  ];
  const tileW = inner / tiles.length;
  tiles.forEach(([label, value, fill], i) => {
    const x = MARGIN + i * tileW;
    texts.push(text(label, x, 520, 22, 'body', CARD_COLORS.dust, tileW - 24));
    texts.push(text(value, x, 562, 36, 'mono', fill, tileW - 24));
  });
  texts.push(text(host, CARD_WIDTH - MARGIN, 604, 18, 'mono', CARD_COLORS.dust, inner / 2, 'end'));
  return { width: CARD_WIDTH, height: CARD_HEIGHT, drawing, nodes, edges, texts, stats };
}
