import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../incident/prng';
import { normalizeGraph } from '../schema/normalize-graph';
import { getBoon } from './boons';
import { activeBoonFor, generateBoonOffer, rollBoon, usefulBoons, waveGain, type BoonOfferState } from './boon-offer';
import type { ActiveCurse } from './effects';
import { assess, eligibleCurses } from './offer';
import { buildPrereqContext, matches } from './prereq';
import { ROGUE_RULES_V3 as R } from './rules';
import { drawing, randomDrawing } from './test-graphs';

function boonState(over: Partial<BoonOfferState> = {}): BoonOfferState {
  return {
    seed: 5, round: 5, curses: [], relics: [], bonusCapUsd: 0, integrity: { value: 100, max: 100 }, unlocked: [...R.startUnlocked],
    offerHistory: [], lastPurseUse: 0.5, frozen: false, rerolls: 0, boons: [], boonOffersMade: 0, boonHistory: [], lastOutcome: 'clean', ...over,
  };
}

/** Design §13.8: Cliente → LB → App ×5 → Redis (hit 90 %) and Postgres (2 shards, factor 3), Viralizou I and Avalanche I. */
const EXAMPLE = normalizeGraph(
  drawing(
    [['client', 'client_web'], ['lb', 'load_balancer'], ['app', 'app_server', 5], ['redis', 'cache_redis', 1, { kind: 'cache', hitRate: 90 }], ['postgres', 'sql_db', 1, { kind: 'sql_db', shardCount: 2, replicationFactor: 3, keySkew: 10 }]],
    ['client>lb', 'lb>app', 'app>redis', 'app>postgres'],
  ),
);
const EXAMPLE_CURSES: ActiveCurse[] = [
  { curseId: 'traffic_surge', tier: 1, targetNodeId: null, since: 2 },
  { curseId: 'cache_stampede', tier: 1, targetNodeId: 'redis', since: 4 },
];

describe('rollBoon (RG-13)', () => {
  it('uses 35 % after a clean wave and 55 % after a wounded one', () => {
    expect(rollBoon({ seed: 1, round: 3, boonOffersMade: 0, lastOutcome: 'clean' }, R).chance).toBe(35);
    expect(rollBoon({ seed: 1, round: 3, boonOffersMade: 0, lastOutcome: 'wounded' }, R).chance).toBe(55);
  });

  it('never on rounds 1, 2, 4, 6, 8, 10; guaranteed on round 5 without a previous offer; never past 3 offers (200 seeds)', () => {
    for (let seed = 0; seed < 200; seed++) {
      let made = 0;
      for (let round = 1; round <= 10; round++) {
        const roll = rollBoon({ seed, round, boonOffersMade: made, lastOutcome: seed % 2 ? 'wounded' : 'clean' }, R);
        if (round % 2 === 0 || round === 1) expect(roll.offered).toBe(false);
        if (round === 5 && made === 0) expect(roll.offered).toBe(true);
        if (roll.offered) made++;
      }
      expect(made).toBeLessThanOrEqual(3);
      expect(rollBoon({ seed, round: 9, boonOffersMade: 3, lastOutcome: 'wounded' }, R).offered).toBe(false);
    }
  });

  it('is the same for the same seed and round', () => {
    expect(rollBoon({ seed: 9, round: 7, boonOffersMade: 1, lastOutcome: 'clean' }, R)).toEqual(rollBoon({ seed: 9, round: 7, boonOffersMade: 1, lastOutcome: 'clean' }, R));
  });
});

describe('generateBoonOffer (RG-14)', () => {
  it('coherent and never useless: prerequisites hold, wave cards gain, distinct families, ≤ 1 legendary, none before round 5 (120 drawings)', () => {
    // 120 seeded drawings cover every case the property touches (asserted at the end); each offer simulates up to
    // ~20 waves, so 500 drawings took 8 s locally and timed out on the CI runner (AGENTS.md: > 10 s per file is a defect).
    const rand = mulberry32(404);
    let offers = 0;
    const seen = new Set<string>();
    for (let i = 0; i < 120; i++) {
      const g = randomDrawing(rand);
      const round = [3, 5, 7, 9][i % 4]!;
      const probe = boonState({ round });
      const pool = eligibleCurses(probe, assess(g, probe, R), R);
      const curses: ActiveCurse[] = pool.filter(() => rand() < 0.3).slice(0, 3).map((c) => ({ curseId: c.def.id, tier: c.tier, targetNodeId: c.targets[0] ?? null, since: round - 1 }));
      const s = boonState({ seed: Math.floor(rand() * 2 ** 32), round, curses, integrity: { value: 40 + Math.floor(rand() * 61), max: 100 }, lastPurseUse: rand(), lastOutcome: rand() < 0.5 ? 'clean' : 'wounded' });
      const offer = generateBoonOffer(g, s, R);
      if (!offer) continue;
      offers++;
      seen.add(`hand${offer.cards.length}`).add(`round${round}`);
      expect(offer.cards.length).toBeGreaterThanOrEqual(1);
      expect(offer.cards.length).toBeLessThanOrEqual(3);
      const defs = offer.cards.map((c) => getBoon(c.boonId)!);
      expect(new Set(defs.map((d) => d.family)).size).toBe(defs.length);
      expect(defs.filter((d) => d.rarity === 'legendary').length).toBeLessThanOrEqual(1);
      if (round < 5) expect(defs.some((d) => d.rarity === 'legendary')).toBe(false);
      for (const card of offer.cards) {
        const def = getBoon(card.boonId)!;
        seen.add(def.rarity);
        if (card.intensity < 100) seen.add('reduced');
        if (def.useful === 'wave') {
          expect(card.preview).not.toBeNull();
          expect(waveGain(card.preview!.before, card.preview!.after)).toBe(true);
          if (def.governed) {
            const cap = def.governed.multiNode ? R.boons.capMultiNode : R.boons.capPerNode;
            expect(card.preview!.before.peakPct / Math.max(1, card.preview!.after.peakPct)).toBeLessThanOrEqual(cap + 1e-9);
          }
        }
      }
    }
    expect(offers).toBeGreaterThan(80);
    for (const k of ['hand2', 'hand3', 'round3', 'round9', 'legendary', 'rare', 'reduced']) expect(seen, k).toContain(k);
  });

  it('every card’s prerequisite holds in the sealed drawing and the run', () => {
    const s = boonState({ curses: EXAMPLE_CURSES, integrity: { value: 55, max: 100 }, lastOutcome: 'wounded' });
    const offer = generateBoonOffer(EXAMPLE, s, R)!;
    const run = { curses: s.curses, relics: [], integrity: s.integrity, lockedForFinding: [], nextOfferMaxDanger: 0 };
    const ctx = buildPrereqContext(EXAMPLE, { round: 5, purseUse: s.lastPurseUse, unlocked: s.unlocked, run });
    for (const c of offer.cards) {
      const def = getBoon(c.boonId)!;
      if (!('lockedTypeForFinding' in def.prereq) && !('nextOfferHasDangerMin' in def.prereq)) expect(matches(def.prereq, ctx), c.boonId).toBe(true);
    }
  });

  it('example of §13.8: Feature flag helps and Staff aims at the Postgres', () => {
    const s = boonState({ curses: EXAMPLE_CURSES, integrity: { value: 55, max: 100 }, lastOutcome: 'wounded' });
    const useful = usefulBoons(EXAMPLE, s, R);
    const flag = useful.find((u) => u.def.id === 'feature_flag');
    expect(flag).toBeDefined();
    expect(flag!.card.preview!.after.damage).toBeLessThanOrEqual(flag!.card.preview!.before.damage);
    const staff = useful.find((u) => u.def.id === 'staff_oncall');
    if (staff) expect(staff.card.target).toBe('postgres');
  });

  it('a boon already active is not offered; with two timed boons active only instant and vision boons come', () => {
    const s = boonState({ curses: EXAMPLE_CURSES, lastOutcome: 'wounded', integrity: { value: 55, max: 100 }, boons: [
      { boonId: 'feature_flag', from: 4, until: 6, charges: null, intensity: 100, target: null },
      { boonId: 'spot_instances', from: 4, until: null, charges: null, intensity: 100, target: null },
    ] });
    const ids = usefulBoons(EXAMPLE, s, R).map((u) => u.def);
    expect(ids.map((d) => d.id)).not.toContain('feature_flag');
    for (const d of ids) expect(d.duration.kind === 'instant' || d.duration.kind === 'nextOffer' || d.family === 'vision').toBe(true);
  });

  it('no Circuit breaker for the owner of the relic; no Accepted answer under Vendor lock-in', () => {
    const gw = normalizeGraph(drawing([['client', 'client_web'], ['lb', 'load_balancer'], ['gw', 'api_gateway', 1, { kind: 'api_gateway', retryMax: 3 }], ['app', 'app_server', 2], ['sql', 'sql_db']], ['client>lb', 'lb>gw', 'gw>app', 'app>sql']));
    const curses: ActiveCurse[] = [{ curseId: 'flaky_link', tier: 2, targetNodeId: 'app', since: 2 }, { curseId: 'vendor_freeze', tier: 1, targetNodeId: null, since: 4 }];
    const withRelic = boonState({ round: 7, curses, relics: [{ relicId: 'circuit_breaker', since: 2, charges: null }] });
    const ids = usefulBoons(gw, withRelic, R).map((u) => u.def.id);
    expect(ids).not.toContain('circuit_breaker_boon');
    expect(ids).not.toContain('accepted_answer');
  });

  it('same seed, drawing and state give the same hand; the intensity shown is the one used', () => {
    const s = boonState({ curses: EXAMPLE_CURSES, lastOutcome: 'wounded' });
    const a = generateBoonOffer(EXAMPLE, s, R);
    expect(generateBoonOffer(EXAMPLE, s, R)).toEqual(a);
    for (const c of a!.cards) expect(activeBoonFor(c, getBoon(c.boonId)!, 5).intensity).toBe(c.intensity);
  });
});
