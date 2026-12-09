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

const crosses = (a: PlaceRect, b: PlaceRect): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * Where the status line goes so a card floating over the canvas (`data-canvas-occluder`, e.g. the daily
 * diagnosis) never hides it: it first ends before a card on its right, if what is left still reads
 * (STATUS_MIN_WIDTH), otherwise it goes up above the card. null keeps the line where the stylesheet puts it.
 */
export function placeStatus(canvas: PlaceRect, status: PlaceRect, occluders: readonly PlaceRect[], minWidth = STATUS_MIN_WIDTH): StatusPlacement | null {
  const hits = occluders.filter((o) => o.right > o.left && o.bottom > o.top && crosses(o, status));
  if (hits.length === 0) return null;
  const roomLeft = Math.min(...hits.map((o) => o.left)) - GAP - status.left;
  if (hits.every((o) => o.left > status.left) && roomLeft >= minWidth) return { maxWidth: Math.floor(roomLeft) };
  const top = Math.min(...hits.map((o) => o.top));
  return { bottom: Math.ceil(canvas.bottom - top + GAP) };
}
