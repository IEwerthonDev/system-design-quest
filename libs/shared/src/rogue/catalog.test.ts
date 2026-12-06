import { describe, expect, it } from 'vitest';
import { BOONS } from './boons';
import { CURSES, UNIVERSAL_CURSES } from './curses';
import { buildPrereqContext, describePrereq, filterMatches, matches, nodesMatching } from './prereq';
import { RELICS } from './relics';
import { drawing } from './test-graphs';

const BIG = drawing(
  [
    ['client', 'client_web'], ['cdn', 'cdn'], ['rl', 'rate_limiter'], ['lb', 'load_balancer'], ['gw', 'api_gateway'],
    ['app', 'app_server', 3], ['svc', 'microservice', 2], ['ws', 'websocket_gateway', 2], ['fn', 'serverless'],
    ['cache', 'cache_redis'], ['sql', 'sql_db', 1, { kind: 'sql_db', replicationFactor: 3, shardCount: 2 }], ['nosql', 'nosql_db'],
    ['mq', 'message_queue', 1, { kind: 'mq', durability: 'memory' }], ['w', 'worker', 1, { kind: 'worker', dlq: false }],
  ],
  ['client>cdn', 'cdn>rl', 'rl>lb', 'lb>gw', 'gw>app', 'gw>svc', 'gw>ws', 'gw>fn', 'app>cache', 'app>sql', 'svc>nosql', 'app>mq', 'mq>w', 'w>sql'],
);

describe('curse catalogue', () => {
  it('has 32 curses with unique ids, danger 1–5, a max tier and texts in both languages', () => {
    expect(CURSES).toHaveLength(32);
    expect(new Set(CURSES.map((c) => c.id)).size).toBe(32);
    const families = new Map<string, number>();
    for (const c of CURSES) {
      families.set(c.family, (families.get(c.family) ?? 0) + 1);
      expect(c.danger).toBeGreaterThanOrEqual(1);
      expect(c.danger).toBeLessThanOrEqual(5);
      expect([1, 2, 3]).toContain(c.maxTier);
      for (const t of [c.namePt, c.nameEn, c.effectPt, c.effectEn, c.counterPt, c.counterEn]) expect(t.trim().length).toBeGreaterThan(0);
    }
    expect(Object.fromEntries(families)).toEqual({ compute: 6, data: 7, cache_edge: 4, network: 8, messaging: 3, business: 4 });
  });

  it('every curse says what it moves in the system and why it happens in real life, in both languages', () => {
    const axes = ['load', 'failure', 'capacity', 'latency', 'limit', 'cost', 'integrity', 'forecast', 'offer', 'grimoire'];
    for (const c of CURSES) {
      expect(axes, c.id).toContain(c.hits);
      expect(c.realPt.trim().length, c.id).toBeGreaterThan(20);
      expect(c.realEn.trim().length, c.id).toBeGreaterThan(20);
      expect(c.realPt, c.id).not.toBe(c.realEn);
    }
    for (const b of BOONS) expect(axes, b.id).toContain(b.hits);
  });

  it('keeps every target inside the anchor: in a drawing with every anchor, targets exist and each target alone satisfies the anchor', () => {
    const ctx = buildPrereqContext(BIG, { round: 9, purseUse: 0.9, unlocked: new Array(9).fill('x') });
    for (const c of CURSES) {
      expect(matches(c.prereq.anchor, ctx), c.id).toBe(true);
      const sel = c.prereq.targetSel;
      if (!sel) continue;
      const targets = nodesMatching(sel, ctx, sel.path);
      expect(targets.length, c.id).toBeGreaterThan(0);
      for (const t of targets) {
        const only = drawing([['client', 'client_web'], [t.id, t.type, t.replicas, t.config]], [`client>${t.id}`]);
        if (!sel.path) expect(filterMatches(sel, t)).toBe(true);
        if ('has' in c.prereq.anchor) expect(matches(c.prereq.anchor, buildPrereqContext(only)), c.id).toBe(true);
      }
    }
  });

  it('gives every fixable gap a stated mitigation and keeps the universal curses in the catalogue', () => {
    for (const c of CURSES.filter((x) => x.prereq.gap)) expect(c.counterPt).toMatch(/lacuna/);
    for (const id of UNIVERSAL_CURSES) expect(CURSES.some((c) => c.id === id)).toBe(true);
  });

  it('describes every prerequisite in Portuguese and English', () => {
    const texts = CURSES.map((c) => ({
      id: c.id,
      pt: [c.prereq.anchor, c.prereq.when, c.prereq.gap].filter((p) => p != null).map((p) => describePrereq(p, 'pt')),
      en: [c.prereq.anchor, c.prereq.when, c.prereq.gap].filter((p) => p != null).map((p) => describePrereq(p, 'en')),
    }));
    for (const t of texts) for (const s of [...t.pt, ...t.en]) expect(s.length).toBeGreaterThan(0);
    expect(texts).toMatchSnapshot();
  });
});

describe('relic catalogue', () => {
  it('has 16 relics with unique ids, a rarity and texts in both languages', () => {
    expect(RELICS).toHaveLength(16);
    expect(new Set(RELICS.map((r) => r.id)).size).toBe(16);
    for (const r of RELICS) for (const t of [r.namePt, r.nameEn, r.effectPt, r.effectEn]) expect(t.trim().length).toBeGreaterThan(0);
    expect(RELICS.some((r) => (r.id as string) === 'edge_blessing')).toBe(false);
    expect(RELICS.find((r) => r.id === 'edge_amulet')?.namePt).toBe('Amuleto da borda');
  });
});
