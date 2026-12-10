export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Approximate node card footprint when the DOM cannot measure it (jsdom, first paint). */
export const NODE_BOX = { w: 200, h: 120 } as const;
const GAP = 24;
/** Rows of the auto-placement keep ≥ 64px between cards so an edge pill and the card tray fit (CANVAS-V2 §5). */
export const ROW_GAP = 64;

export function boxesIntersect(a: Box, b: Box, pad = 0): boolean {
  return (
    a.x < b.x + b.w + pad &&
    a.x + a.w + pad > b.x &&
    a.y < b.y + b.h + pad &&
    a.y + a.h + pad > b.y
  );
}

/**
 * Nearest free spot for a new node (tap / keyboard add): starts at `desired` and walks a
 * square spiral on a grid one card apart, so successive adds never stack on top of each other.
 */
export function findFreePosition(
  occupied: readonly Box[],
  desired: Point,
  size: { w: number; h: number } = NODE_BOX,
  maxRings = 12,
): Point {
  const fits = (p: Point): boolean =>
    !occupied.some(
      (o) =>
        p.x < o.x + o.w + GAP / 2 &&
        p.x + size.w + GAP / 2 > o.x &&
        p.y < o.y + o.h + ROW_GAP &&
        p.y + size.h + ROW_GAP > o.y,
    );
  if (fits(desired)) {
    return desired;
  }
  const stepX = size.w + GAP;
  const stepY = size.h + ROW_GAP;
  for (let ring = 1; ring <= maxRings; ring += 1) {
    const candidates: Point[] = [];
    for (let dx = -ring; dx <= ring; dx += 1) {
      for (let dy = -ring; dy <= ring; dy += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        candidates.push({ x: desired.x + dx * stepX, y: desired.y + dy * stepY });
      }
    }
    candidates.sort(
      (a, b) =>
        Math.hypot(a.x - desired.x, (a.y - desired.y) * 1.5) -
        Math.hypot(b.x - desired.x, (b.y - desired.y) * 1.5),
    );
    const hit = candidates.find((c) => c.x >= 0 && c.y >= 0 && fits(c));
    if (hit) {
      return hit;
    }
  }
  return { x: desired.x + GAP, y: desired.y + GAP };
}

export interface ViewTransform {
  scale: number;
  panX: number;
  panY: number;
}

/** Zoom mínimo do Enquadrar quando um painel fixo (Diagnóstico, barra do chefe) tira espaço do canvas. */
export const PANEL_MIN_SCALE = 0.2;

/** O desenho inteiro (com a margem) cabe na área que sobra dentro das bordas? */
function fitsInside(boxes: readonly Box[], viewport: { width: number; height: number }, t: ViewTransform, insets: FitInsets, margin: number): boolean {
  const left = (insets.left ?? 0) + margin;
  const top = (insets.top ?? 0) + margin;
  const right = viewport.width - (insets.right ?? 0) - margin;
  const bottom = viewport.height - (insets.bottom ?? 0) - margin;
  return boxes.every((b) => {
    const x = b.x * t.scale + t.panX;
    const y = b.y * t.scale + t.panY;
    return x >= left - 1 && y >= top - 1 && x + b.w * t.scale <= right + 1 && y + b.h * t.scale <= bottom + 1;
  });
}

/**
 * Enquadrar com painéis por cima do canvas. `hard` são os cartões fixos (Diagnóstico, barra do chefe), `all` soma a
 * linha de status, que só fica com seu espaço se o desenho inteiro ainda couber (senão ela desvia das peças). Se nem
 * sem a linha o desenho cabe no zoom mínimo, o zoom desce até {@link PANEL_MIN_SCALE}: a altura do painel muda com
 * a fonte do sistema (ex. ≤ e ≥ fora do recorte da woff2), e peça embaixo de painel some de verdade.
 */
export function fitAroundPanels(
  boxes: readonly Box[],
  viewport: { width: number; height: number },
  panels: { hard: FitInsets; all: FitInsets },
  options: { margin?: number; minScale?: number } = {},
): ViewTransform {
  const margin = options.margin ?? 48;
  const withLine = fitTransform(boxes, viewport, { ...options, insets: panels.all });
  if (fitsInside(boxes, viewport, withLine, panels.all, margin)) return withLine;
  const hard = fitTransform(boxes, viewport, { ...options, insets: panels.hard });
  if (fitsInside(boxes, viewport, hard, panels.hard, margin)) return hard;
  const covered = Object.values(panels.hard).some((v) => (v ?? 0) > 0);
  const floor = Math.min(options.minScale ?? 0.4, PANEL_MIN_SCALE);
  return covered ? fitTransform(boxes, viewport, { ...options, minScale: floor, insets: panels.hard }) : hard;
}

export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Grows a card's world box by the labels that stick out of it (bottleneck flag, refused-queue badge),
 * measured on screen at the current `scale`, so Enquadrar keeps them in view too.
 */
export function withOverhang(box: Box, card: ScreenRect, parts: readonly ScreenRect[], scale: number): Box {
  const k = scale > 0 ? scale : 1;
  let left = 0;
  let top = 0;
  let right = 0;
  let bottom = 0;
  for (const p of parts) {
    if (p.right - p.left <= 0 || p.bottom - p.top <= 0) continue;
    left = Math.max(left, card.left - p.left);
    top = Math.max(top, card.top - p.top);
    right = Math.max(right, p.right - card.right);
    bottom = Math.max(bottom, p.bottom - card.bottom);
  }
  return { x: box.x - left / k, y: box.y - top / k, w: box.w + (left + right) / k, h: box.h + (top + bottom) / k };
}

export interface FitInsets {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

/**
 * Pan/zoom so every box fits the viewport with a margin ("ajustar à tela"). A drawing too tall even at minScale is
 * centred, unless a card covers the top (`insets.top`): then it starts right under it, so its first row is never hidden.
 */
export function fitTransform(
  boxes: readonly Box[],
  viewport: { width: number; height: number },
  options: { margin?: number; minScale?: number; maxScale?: number; insets?: FitInsets; anchorTop?: boolean } = {},
): ViewTransform {
  const margin = options.margin ?? 48;
  const top = Math.max(0, options.insets?.top ?? 0);
  const bottom = Math.max(0, options.insets?.bottom ?? 0);
  const left = Math.max(0, options.insets?.left ?? 0);
  const right = Math.max(0, options.insets?.right ?? 0);
  if (top + bottom + left + right > 0 && viewport.height - top - bottom > 0 && viewport.width - left - right > 0) {
    const inner = fitTransform(boxes, { width: viewport.width - left - right, height: viewport.height - top - bottom }, { ...options, insets: undefined, anchorTop: top > 0 });
    return { ...inner, panX: inner.panX + Math.round(left), panY: inner.panY + Math.round(top) };
  }
  const minScale = options.minScale ?? 0.4;
  const maxScale = options.maxScale ?? 1;
  if (boxes.length === 0 || viewport.width <= 0 || viewport.height <= 0) {
    return { scale: 1, panX: 0, panY: 0 };
  }
  const minX = Math.min(...boxes.map((b) => b.x));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.w));
  const maxY = Math.max(...boxes.map((b) => b.y + b.h));
  const contentW = Math.max(1, maxX - minX);
  const contentH = Math.max(1, maxY - minY);
  const raw = Math.min(
    (viewport.width - margin * 2) / contentW,
    (viewport.height - margin * 2) / contentH,
  );
  const scale = Math.round(Math.min(maxScale, Math.max(minScale, raw)) * 100) / 100;
  const panX = (viewport.width - contentW * scale) / 2 - minX * scale;
  const tooTall = contentH * scale > viewport.height - margin * 2;
  const panY = options.anchorTop && tooTall ? margin - minY * scale : (viewport.height - contentH * scale) / 2 - minY * scale;
  return { scale, panX: Math.round(panX), panY: Math.round(panY) };
}

export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Correção do Enquadrar quando parte do conteúdo tem tamanho fixo na tela (marcadores de nota, 46 px em qualquer
 * zoom): mede-se na tela a caixa de tudo (`union`) e a área livre (`free`, já sem painéis e com a margem). Se não
 * cabe, reduz o zoom na proporção (os pixels fixos não encolhem, por isso quem chama repete até caber); se cabe,
 * só desloca para centrar. Devolve `null` quando já está dentro e centrado o bastante.
 */
export function refitScreenBox(
  union: ScreenRect,
  free: ScreenRect,
  view: ViewTransform,
  options: { minScale?: number } = {},
): ViewTransform | null {
  const uw = union.right - union.left;
  const uh = union.bottom - union.top;
  const fw = free.right - free.left;
  const fh = free.bottom - free.top;
  if (uw <= 0 || uh <= 0 || fw <= 0 || fh <= 0) return null;
  const inside = union.left >= free.left - 0.5 && union.right <= free.right + 0.5 && union.top >= free.top - 0.5 && union.bottom <= free.bottom + 0.5;
  if (inside) return null;
  const ratio = Math.min(1, fw / uw, fh / uh);
  const minScale = options.minScale ?? 0.05;
  const scale = ratio < 1 ? Math.max(minScale, Math.floor(view.scale * ratio * 0.98 * 1000) / 1000) : view.scale;
  /* o zoom muda em volta da origem do mundo: a caixa nova (aprox.) escala em torno do pan atual */
  const k = scale / view.scale;
  const left = view.panX + (union.left - view.panX) * k;
  const top = view.panY + (union.top - view.panY) * k;
  const w = uw * k;
  const h = uh * k;
  const panX = view.panX + (free.left + (fw - w) / 2 - left);
  const panY = view.panY + (h > fh ? free.top - top : free.top + (fh - h) / 2 - top);
  return { scale, panX: Math.round(panX), panY: Math.round(panY) };
}

export type AnchorSide = 'left' | 'right' | 'top' | 'bottom';

export interface EdgeAnchors {
  from: Point;
  to: Point;
  /** Omitted for the classic right → left case. */
  sides?: { from: AnchorSide; to: AnchorSide };
}

/**
 * Picks the card sides an edge leaves and enters so the curve never wraps around a card:
 * target to the right → right/left; below → bottom/top; above → top/bottom; otherwise left/right.
 * With `vertical` (touch, portrait: the flow runs top to bottom) below/above win over the side.
 */
export function edgeAnchors(a: Box, b: Box, options: { vertical?: boolean } = {}): EdgeAnchors {
  const midA = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const midB = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  if (options.vertical) {
    if (b.y >= a.y + a.h - 8) {
      return { from: { x: midA.x, y: a.y + a.h }, to: { x: midB.x, y: b.y }, sides: { from: 'bottom', to: 'top' } };
    }
    if (b.y + b.h <= a.y + 8) {
      return { from: { x: midA.x, y: a.y }, to: { x: midB.x, y: b.y + b.h }, sides: { from: 'top', to: 'bottom' } };
    }
  }
  if (b.x >= a.x + a.w - 8) {
    return { from: { x: a.x + a.w, y: midA.y }, to: { x: b.x, y: midB.y } };
  }
  if (b.y >= a.y + a.h) {
    return { from: { x: midA.x, y: a.y + a.h }, to: { x: midB.x, y: b.y }, sides: { from: 'bottom', to: 'top' } };
  }
  if (b.y + b.h <= a.y) {
    return { from: { x: midA.x, y: a.y }, to: { x: midB.x, y: b.y + b.h }, sides: { from: 'top', to: 'bottom' } };
  }
  return { from: { x: a.x, y: midA.y }, to: { x: b.x + b.w, y: midB.y }, sides: { from: 'left', to: 'right' } };
}

export type TraySide = 'below' | 'above' | 'right';

/**
 * Where the selected card's tray (stepper + gear) goes so it never covers a neighbour:
 * below if free, else above, else to the right (AABB against every other card).
 */
export function traySide(card: Box, others: readonly Box[], tray: { w: number; h: number; gap: number }): TraySide {
  const free = (b: Box): boolean => !others.some((o) => boxesIntersect(b, o, 2));
  const w = Math.max(card.w + 8, tray.w);
  const below = { x: card.x - 4, y: card.y + card.h + tray.gap, w, h: tray.h };
  if (free(below)) return 'below';
  const above = { x: card.x - 4, y: card.y - tray.gap - tray.h, w, h: tray.h };
  if (free(above)) return 'above';
  return 'right';
}
