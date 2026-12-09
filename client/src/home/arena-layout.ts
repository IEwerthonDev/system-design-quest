export type ArenaFlow = 'wide' | 'tall';

export interface ArenaPoint {
  x: number;
  y: number;
}

export interface ArenaLayout {
  flow: ArenaFlow;
  card: ArenaCardSize;
  width: number;
  height: number;
  cards: Record<string, ArenaPoint>;
}

export interface ArenaCardSize {
  w: number;
  h: number;
}

export const ARENA_CARD: ArenaCardSize = { w: 128, h: 46 };
/** Narrower cards for small scenes: the label shortens, rune and health stay the same size. */
export const ARENA_CARD_COMPACT: ArenaCardSize = { w: 96, h: 46 };

/**
 * Columns by the longest path from the traffic sources (a back edge never pushes a node further), rows in drawing
 * order. `wide` flows left to right, `tall` top to bottom; the horde comes in from the left or the top.
 */
export function layoutArena(
  nodes: ReadonlyArray<{ id: string; source: boolean }>,
  edges: ReadonlyArray<{ from: string; to: string }>,
  flow: ArenaFlow,
  card: ArenaCardSize = ARENA_CARD,
): ArenaLayout {
  const gap = { along: flow === 'wide' ? (card.w < ARENA_CARD.w ? 30 : 46) : 28, across: 14 };
  const out = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  for (const e of edges) if (out.has(e.from) && out.has(e.to)) out.get(e.from)!.push(e.to);
  const roots = nodes.filter((n) => n.source).map((n) => n.id);
  if (roots.length === 0 && nodes[0]) roots.push(nodes[0].id);
  const order: string[] = [];
  const state = new Map<string, 'open' | 'done'>();
  const forward = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  const visit = (id: string): void => {
    state.set(id, 'open');
    for (const to of out.get(id)!) {
      if (state.get(to) === 'open') continue;
      forward.get(id)!.push(to);
      if (!state.has(to)) visit(to);
    }
    state.set(id, 'done');
    order.push(id);
  };
  for (const r of roots) if (!state.has(r)) visit(r);
  const depth = new Map<string, number>(nodes.map((n) => [n.id, state.has(n.id) ? 0 : -1]));
  for (const id of order.reverse()) {
    for (const to of forward.get(id)!) depth.set(to, Math.max(depth.get(to)!, depth.get(id)! + 1));
  }
  const last = Math.max(0, ...depth.values());
  for (const [id, d] of depth) if (d < 0) depth.set(id, last + 1);

  const columns: string[][] = [];
  for (const n of nodes) {
    const d = depth.get(n.id)!;
    (columns[d] ??= []).push(n.id);
  }
  const filled = columns.filter((c) => c && c.length > 0);
  const tallest = Math.max(1, ...filled.map((c) => c.length));
  const alongStep = (flow === 'wide' ? card.w : card.h) + gap.along;
  const acrossStep = (flow === 'wide' ? card.h : card.w) + gap.across;
  const acrossSize = tallest * acrossStep - gap.across;
  const cards: Record<string, ArenaPoint> = {};
  filled.forEach((column, ci) => {
    const offset = (acrossSize - (column.length * acrossStep - gap.across)) / 2;
    column.forEach((id, ri) => {
      const along = ci * alongStep;
      const across = offset + ri * acrossStep;
      cards[id] = flow === 'wide' ? { x: along, y: across } : { x: across, y: along };
    });
  });
  const alongSize = filled.length * alongStep - gap.along;
  return flow === 'wide'
    ? { flow, card, width: alongSize, height: acrossSize, cards }
    : { flow, card, width: acrossSize, height: alongSize, cards };
}
