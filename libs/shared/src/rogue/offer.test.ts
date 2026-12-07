import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../incident/prng';
import { normalizeGraph } from '../schema/normalize-graph';
import { getCurse, type CurseId } from './curses';
import { assess, eligibleCurses, generateOffer, previewNextWave, RUNE_TYPES, type OfferState } from './offer';
import { buildPrereqContext, matches, nodesMatching } from './prereq';
import { ROGUE_RULES_V3 as R } from './rules';
import { CACHED, drawing, randomDrawing, START } from './test-graphs';

function offerState(over: Partial<OfferState> = {}): OfferState {
  return {
    seed: 99, round: 4, curses: [], relics: [], bonusCapUsd: 0, integrity: { value: 100, max: 100 },
    unlocked: [...R.startUnlocked], offerHistory: [], lastPurseUse: 0.5, frozen: false, rerolls: 0, ...over,
  };
}

const graphs = (() => {
  const rand = mulberry32(2026);
  return Array.from({ length: 500 }, () => randomDrawing(rand));
})();

describe('generateOffer: coherent hand (RG-04)', () => {
  it('never offers a curse whose anchor, gap or target is false in the sealed drawing (500 drawings)', () => {
    const rand = mulberry32(7);
    graphs.forEach((g, i) => {
      const round = [2, 4, 6, 8][i % 4]!;
      const s = offerState({ seed: Math.floor(rand() * 2 ** 32), round, lastPurseUse: rand() });
      const offer = generateOffer(g, s, R, { preview: false });
      expect(offer.cards).toHaveLength(3);
      const ctx = buildPrereqContext(normalizeGraph(g), { round, purseUse: s.lastPurseUse, unlocked: s.unlocked });
      const universals = new Set<CurseId>(['traffic_surge', 'bad_peering', 'latency_slo', 'cfo_audit']);
      for (const card of offer.cards) {
        const def = getCurse(card.curseId)!;
        expect(matches(def.prereq.anchor, ctx), card.curseId).toBe(true);
        if (!universals.has(card.curseId)) {
          if (def.prereq.gap) expect(matches(def.prereq.gap, ctx), card.curseId).toBe(true);
          if (def.prereq.when) expect(matches(def.prereq.when, ctx), card.curseId).toBe(true);
        }
        if (def.prereq.targetSel) expect(nodesMatching(def.prereq.targetSel, ctx, def.prereq.targetSel.path).map((n) => n.id)).toContain(card.targetNodeId);
      }
      const dangers = offer.cards.map((c) => c.danger);
      expect(dangers.some((d) => d <= 2)).toBe(true);
      expect(dangers.filter((d) => d >= 4).length).toBeLessThanOrEqual(1);
      const families = new Set(eligibleCurses(s, assess(g, s, R), R).map((c) => c.def.family));
      if (families.size >= 3) expect(new Set(offer.cards.map((c) => getCurse(c.curseId)!.family)).size).toBe(3);
    });
  }, 20_000);

  it('without Cache (Redis) and CDN there is no cache family; without SQL factor ≥ 2 no replica lag nor failover', () => {
    for (let seed = 0; seed < 60; seed++) {
      const ids = generateOffer(START, offerState({ seed, round: 2 + 2 * (seed % 4) }), R, { preview: false }).cards.map((c) => c.curseId);
      expect(ids.map((id) => getCurse(id)!.family)).not.toContain('cache_edge');
      expect(ids).not.toContain('replica_lag');
      expect(ids).not.toContain('primary_failover');
    }
  });

  it('same seed and drawing give the same hand; the drawing can change it', () => {
    const a = generateOffer(CACHED, offerState(), R, { preview: false });
    expect(generateOffer(CACHED, offerState(), R, { preview: false })).toEqual(a);
    const hands = new Set(Array.from({ length: 20 }, (_, seed) => generateOffer(seed % 2 ? CACHED : START, offerState({ seed: Math.floor(seed / 2) }), R, { preview: false }).cards.map((c) => c.curseId).join()));
    expect(hands.size).toBeGreaterThan(10);
  });

  it('a curse refused in one of the last two hands weighs 25 %', () => {
    const s = offerState();
    const fresh = eligibleCurses(s, assess(CACHED, s, R), R).find((c) => c.def.id === 'missing_index')!;
    const refused = offerState({ offerHistory: [{ ids: ['missing_index', 'traffic_surge', 'cfo_audit'], chosen: 'traffic_surge' }] });
    const after = eligibleCurses(refused, assess(CACHED, refused, R), R).find((c) => c.def.id === 'missing_index')!;
    expect(after.weight).toBe(Math.round(fresh.weight * 0.25));
    const old = offerState({ offerHistory: [{ ids: ['missing_index', 'a', 'b'] as CurseId[], chosen: null }, { ids: [], chosen: null }, { ids: [], chosen: null }] });
    expect(eligibleCurses(old, assess(CACHED, old, R), R).find((c) => c.def.id === 'missing_index')!.weight).toBe(fresh.weight);
  });

  it('an active curse comes back one tier up and leaves the deck at tier III', () => {
    const s2 = offerState({ curses: [{ curseId: 'missing_index', tier: 2, targetNodeId: 'sql', since: 2 }] });
    expect(eligibleCurses(s2, assess(START, s2, R), R).find((c) => c.def.id === 'missing_index')?.tier).toBe(3);
    const s3 = offerState({ curses: [{ curseId: 'missing_index', tier: 3, targetNodeId: 'sql', since: 2 }] });
    expect(eligibleCurses(s3, assess(START, s3, R), R).some((c) => c.def.id === 'missing_index')).toBe(false);
  });

  it('always shows three cards, falling back on the universal curses for a bare drawing', () => {
    const bare = drawing([['client', 'client_web']], []);
    const offer = generateOffer(bare, offerState({ round: 2 }), R, { preview: false });
    expect(offer.cards).toHaveLength(3);
  });

  it('offers a Runa only for a locked type and no Restauração at full Integrity', () => {
    for (let seed = 0; seed < 80; seed++) {
      for (const card of generateOffer(START, offerState({ seed }), R, { preview: false }).cards) {
        if (card.reward.kind === 'rune') {
          expect(R.startUnlocked).not.toContain(card.reward.type);
          expect(RUNE_TYPES).toContain(card.reward.type);
        }
        expect(card.reward.kind).not.toBe('restore');
      }
    }
    const hurt = Array.from({ length: 80 }, (_, seed) => generateOffer(START, offerState({ seed, integrity: { value: 40, max: 100 } }), R, { preview: false }).cards).flat();
    expect(hurt.some((c) => c.reward.kind === 'restore')).toBe(true);
  });

  it('never repeats the exact same reward in one hand', () => {
    for (let seed = 0; seed < 80; seed++) {
      const rewards = generateOffer(START, offerState({ seed }), R, { preview: false }).cards.map((c) => JSON.stringify(c.reward));
      expect(new Set(rewards).size).toBe(rewards.length);
    }
  });

  it('the forecast on each card is the next round runWave with the candidate', () => {
    const s = offerState({ seed: 5, curses: [{ curseId: 'traffic_surge', tier: 1, targetNodeId: null, since: 2 }] });
    const offer = generateOffer(CACHED, s, R);
    for (const card of offer.cards) {
      const w = previewNextWave(CACHED, s, R, { curseId: card.curseId, tier: card.tier, targetNodeId: card.targetNodeId, since: 4 });
      expect(card.preview.outcome).toBe(w.outcome);
      expect(card.preview.damage).toBe(w.damage.total);
      expect(card.preview.marginalDamage).toBe(w.damage.total - offer.basePreview.damage);
    }
  });
});
