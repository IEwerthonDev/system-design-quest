export interface PlaceRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface StatusPlacement {
  /** Narrower line that ends before the card on its right. */
  maxWidth?: number;
  /** Distance from the canvas bottom when the line goes up above the card. */
  bottom?: number;
}

const GAP = 8;
export const STATUS_MIN_WIDTH = 220;
/** Beside a card of the drawing the line may get a little narrower than beside a floating card: it wraps instead. */
const BESIDE_CARD_MIN_WIDTH = 180;

const crosses = (a: PlaceRect, b: PlaceRect): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const real = (r: PlaceRect): boolean => r.right > r.left && r.bottom > r.top;

function besideOccluders(canvas: PlaceRect, status: PlaceRect, occluders: readonly PlaceRect[], minWidth: number): StatusPlacement | null {
  const hits = occluders.filter((o) => crosses(o, status));
  if (hits.length === 0) return null;
  const roomLeft = Math.min(...hits.map((o) => o.left)) - GAP - status.left;
  if (hits.every((o) => o.left > status.left) && roomLeft >= minWidth) return { maxWidth: Math.floor(roomLeft) };
  const top = Math.min(...hits.map((o) => o.top));
  return { bottom: Math.ceil(canvas.bottom - top + GAP) };
}

/** Where the line would be with a placement: a narrower line wraps into more rows of the same height. */
function rectFor(canvas: PlaceRect, status: PlaceRect, place: StatusPlacement | null): PlaceRect {
  const width = status.right - status.left;
  const height = status.bottom - status.top;
  const w = place?.maxWidth != null ? Math.min(width, place.maxWidth) : width;
  const h = height * Math.ceil(width / Math.max(1, w) - 0.01);
  const bottom = place?.bottom != null ? canvas.bottom - place.bottom : status.bottom;
  return { left: status.left, top: bottom - h, right: status.left + w, bottom };
}

/**
 * Where the status line goes so it never hides a card: a card floating over the canvas (`data-canvas-occluder`,
 * e.g. the daily diagnosis or the boss bar) first, then the cards of the drawing. It ends before a card on its
 * right while what is left still reads, otherwise it goes up above the card. null keeps the line where the
 * stylesheet puts it. When no spot clears the drawing, it still never goes under a floating card.
 */
export function placeStatus(
  canvas: PlaceRect,
  status: PlaceRect,
  occluders: readonly PlaceRect[],
  minWidth = STATUS_MIN_WIDTH,
  cards: readonly PlaceRect[] = [],
): StatusPlacement | null {
  const floating = occluders.filter(real);
  const drawing = cards.filter(real);
  const base = besideOccluders(canvas, status, floating, minWidth);
  if (drawing.length === 0) return base;
  const all = [...floating, ...drawing];
  const inside = (r: PlaceRect): boolean => r.top >= canvas.top && r.bottom <= canvas.bottom;
  const clear = (p: StatusPlacement | null): boolean => {
    const r = rectFor(canvas, status, p);
    return inside(r) && !all.some((o) => crosses(o, r));
  };
  if (clear(base)) return base;

  const here = rectFor(canvas, status, base);
  const hits = all.filter((o) => crosses(o, here));
  const roomLeft = Math.min(...hits.map((o) => o.left)) - GAP - status.left;
  if (hits.every((o) => o.left > status.left) && roomLeft >= BESIDE_CARD_MIN_WIDTH) {
    const narrower: StatusPlacement = { ...base, maxWidth: Math.floor(roomLeft) };
    if (clear(narrower)) return narrower;
  }

  let up: StatusPlacement = { bottom: Math.ceil(canvas.bottom - Math.min(...hits.map((o) => o.top)) + GAP) };
  for (let i = 0; i < 8; i++) {
    const r = rectFor(canvas, status, up);
    const blocking = all.filter((o) => crosses(o, r));
    if (blocking.length === 0) return inside(r) ? up : base;
    up = { bottom: Math.ceil(canvas.bottom - Math.min(...blocking.map((o) => o.top)) + GAP) };
  }
  return base;
}
