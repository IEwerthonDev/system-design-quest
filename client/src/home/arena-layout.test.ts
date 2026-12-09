import { describe, expect, it } from 'vitest';
import { ARENA_CARD, ARENA_CARD_COMPACT, layoutArena } from './arena-layout';

const chain = [
  { id: 'web', source: true },
  { id: 'lb', source: false },
  { id: 'app', source: false },
  { id: 'db', source: false },
];
const chainEdges = [
  { from: 'web', to: 'lb' },
  { from: 'lb', to: 'app' },
  { from: 'app', to: 'db' },
];

describe('home arena layout (AD-120)', () => {
  it('wide: one column per hop from the source, left to right, on one line', () => {
    const l = layoutArena(chain, chainEdges, 'wide');
    const xs = chain.map((n) => l.cards[n.id]!.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(new Set(chain.map((n) => l.cards[n.id]!.y)).size).toBe(1);
    expect(l.width).toBe(l.cards.db!.x + ARENA_CARD.w);
    expect(l.height).toBe(ARENA_CARD.h);
  });

  it('tall: the same hops top to bottom', () => {
    const l = layoutArena(chain, chainEdges, 'tall');
    const ys = chain.map((n) => l.cards[n.id]!.y);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    expect(l.width).toBe(ARENA_CARD.w);
  });

  it('a fork sits in the same column, centred; a back edge never pushes a node further', () => {
    const nodes = [...chain, { id: 'cache', source: false }];
    const edges = [...chainEdges, { from: 'app', to: 'cache' }, { from: 'db', to: 'app' }];
    const l = layoutArena(nodes, edges, 'wide');
    expect(l.cards.cache!.x).toBe(l.cards.db!.x);
    expect(l.cards.cache!.y).not.toBe(l.cards.db!.y);
    expect(l.cards.app!.x).toBeLessThan(l.cards.db!.x);
    expect(l.cards.lb!.y).toBe((l.height - ARENA_CARD.h) / 2);
  });

  it('a node nobody reaches goes after the last column; the compact card makes the drawing narrower', () => {
    const l = layoutArena([...chain, { id: 'lost', source: false }], chainEdges, 'wide');
    expect(l.cards.lost!.x).toBeGreaterThan(l.cards.db!.x);
    const compact = layoutArena(chain, chainEdges, 'wide', ARENA_CARD_COMPACT);
    expect(compact.width).toBeLessThan(layoutArena(chain, chainEdges, 'wide').width);
    expect(compact.card).toBe(ARENA_CARD_COMPACT);
  });
});
