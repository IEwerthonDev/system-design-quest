export type ArenaFlow = 'wide' | 'tall';

export interface ArenaPoint {
  x: number;
  y: number;
}

/** Which band (row of a wide flow, column of a tall one) a card sits in, and which way that band runs. */
export interface ArenaLane {
  band: number;
  dir: 1 | -1;
}

export interface ArenaLayout {
  flow: ArenaFlow;
  card: ArenaCardSize;
  width: number;
  height: number;
  cards: Record<string, ArenaPoint>;
  lanes: Record<string, ArenaLane>;
  /** Hops from the source, before any wrap. */
  columns: number;
}

export interface ArenaCardSize {
  w: number;
  h: number;
}

export const ARENA_CARD: ArenaCardSize = { w: 140, h: 56 };
/** Narrower cards for small scenes: rune and health stay the same size, the name takes two lines. */
export const ARENA_CARD_COMPACT: ArenaCardSize = { w: 116, h: 56 };

/**
 * Columns by the longest path from the traffic sources (a back edge never pushes a node further), rows in drawing
 * order. `wide` flows left to right, `tall` top to bottom; the horde comes in from the left or the top. A long path
 * wraps every `perBand` columns into a new band that runs the other way (a snake), so the cards stay big.
 */
export function layoutArena(
  nodes: ReadonlyArray<{ id: string; source: boolean }>,
  edges: ReadonlyArray<{ from: string; to: string }>,
  flow: ArenaFlow,
  card: ArenaCardSize = ARENA_CARD,
  perBand = Infinity,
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
  const per = Math.max(1, Math.min(filled.length, Math.floor(perBand)));
  const bands: string[][][] = [];
  for (let i = 0; i < filled.length; i += per) bands.push(filled.slice(i, i + per));
  const alongStep = (flow === 'wide' ? card.w : card.h) + gap.along;
  const acrossStep = (flow === 'wide' ? card.h : card.w) + gap.across;
  const bandGap = gap.along;
  const cards: Record<string, ArenaPoint> = {};
  const lanes: Record<string, ArenaLane> = {};
  let bandStart = 0;
  bands.forEach((band, bi) => {
    const tallest = Math.max(1, ...band.map((c) => c.length));
    const bandSize = tallest * acrossStep - gap.across;
    const dir: 1 | -1 = bi % 2 === 0 ? 1 : -1;
    band.forEach((column, ci) => {
      const offset = (bandSize - (column.length * acrossStep - gap.across)) / 2;
      const slot = dir === 1 ? ci : per - 1 - ci;
      column.forEach((id, ri) => {
        const along = slot * alongStep;
        const across = bandStart + offset + ri * acrossStep;
        cards[id] = flow === 'wide' ? { x: along, y: across } : { x: across, y: along };
        lanes[id] = { band: bi, dir };
      });
    });
    bandStart += bandSize + bandGap;
  });
  const alongSize = per * alongStep - gap.along;
  const acrossSize = Math.max(0, bandStart - bandGap);
  return flow === 'wide'
    ? { flow, card, width: alongSize, height: acrossSize, cards, lanes, columns: filled.length }
    : { flow, card, width: acrossSize, height: alongSize, cards, lanes, columns: filled.length };
}
