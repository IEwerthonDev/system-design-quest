export interface Rect { x: number; y: number; w: number; h: number }
export interface StageGeom { s: number; tx: number; ty: number }

/**
 * Keeps the stage nodes clear of the hero text. The stage stays right-aligned; for every node that
 * shares rows with a text block, the scale shrinks until the node starts `gap` px after the text.
 * `nodes` are in world coordinates (before scale), `size` is the world size.
 */
export function clearOfText(g: StageGeom, size: [number, number], nodes: Rect[], text: Rect[], gap = 24): StageGeom {
  let { s, tx, ty } = g;
  const right = tx + size[0] * s;
  const midY = ty + (size[1] * s) / 2;
  for (let i = 0; i < 3; i++) {
    let ns = s;
    for (const n of nodes) {
      const top = ty + n.y * s;
      const bottom = top + n.h * s;
      for (const r of text) {
        if (r.w <= 0 || r.h <= 0 || r.y >= bottom || r.y + r.h <= top) continue;
        const room = right - (r.x + r.w + gap);
        if (room <= 0) continue;
        ns = Math.min(ns, room / (size[0] - n.x));
      }
    }
    if (ns >= s) break;
    s = ns;
    tx = right - size[0] * s;
    ty = midY - (size[1] * s) / 2;
  }
  return { s, tx, ty };
}
