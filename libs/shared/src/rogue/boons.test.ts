import { describe, expect, it } from 'vitest';
import { BOONS, countsAsTimed, getBoon } from './boons';
import { buildPrereqContext, describePrereq, matches, type RunPredState } from './prereq';
import { START } from './test-graphs';

function run(over: Partial<RunPredState> = {}): RunPredState {
  return { curses: [], relics: [], integrity: { value: 100, max: 100 }, lockedForFinding: [], nextOfferMaxDanger: 0, ...over };
}

const ctx = (r: RunPredState) => buildPrereqContext(START, { round: 5, run: r });

describe('boon catalogue', () => {
  it('has 20 boons in 7 families (13 common, 5 rare, 2 legendary) with texts and lessons in both languages', () => {
    expect(BOONS).toHaveLength(20);
    expect(new Set(BOONS.map((b) => b.id)).size).toBe(20);
    const families: Record<string, number> = {};
    const rarities: Record<string, number> = {};
    for (const b of BOONS) {
      families[b.family] = (families[b.family] ?? 0) + 1;
      rarities[b.rarity] = (rarities[b.rarity] ?? 0) + 1;
      for (const t of [b.namePt, b.nameEn, b.textPt, b.textEn, b.lessonPt, b.lessonEn]) expect(t.trim().length).toBeGreaterThan(0);
      if (b.rarity === 'legendary') expect(b.minRound).toBeGreaterThanOrEqual(5);
      expect(['wave', 'delayed', 'risk', 'forecast', 'integrity', 'offer', 'rune', 'purse']).toContain(b.useful);
    }
    expect(families).toEqual({ capacity: 4, data: 2, traffic: 3, incident: 3, team: 4, vision: 2, economy: 2 });
    expect(rarities).toEqual({ common: 13, rare: 5, legendary: 2 });
  });

  it('only effect boons with a duration count toward the two-at-once limit', () => {
    expect(countsAsTimed(getBoon('coffee')!)).toBe(true);
    expect(countsAsTimed(getBoon('spot_instances')!)).toBe(true);
    expect(countsAsTimed(getBoon('rubber_duck')!)).toBe(false);
    expect(countsAsTimed(getBoon('calm_oncall')!)).toBe(false);
    expect(countsAsTimed(getBoon('friday_freeze')!)).toBe(false);
  });

  it('describes every boon prerequisite in Portuguese and English', () => {
    const texts = BOONS.map((b) => ({ id: b.id, pt: describePrereq(b.prereq, 'pt'), en: describePrereq(b.prereq, 'en') }));
    for (const t of texts) {
      expect(t.pt.length).toBeGreaterThan(0);
      expect(t.en.length).toBeGreaterThan(0);
    }
    expect(texts).toMatchSnapshot();
  });
});

describe('run predicates', () => {
  it('curseActive by ids, timing, exclusion and error effect', () => {
    const r = run({ curses: [{ curseId: 'traffic_surge', tier: 1 }, { curseId: 'poison_message', tier: 1 }] });
    expect(matches({ curseActive: { timing: 'strike' } }, ctx(r))).toBe(true);
    expect(matches({ curseActive: { timing: 'strike', notIds: ['traffic_surge'] } }, ctx(r))).toBe(false);
    expect(matches({ curseActive: { effect: 'error' } }, ctx(r))).toBe(true);
    expect(matches({ curseActive: { ids: ['retry_storm'] } }, ctx(r))).toBe(false);
    expect(matches({ curseActive: {} }, ctx(run()))).toBe(false);
  });

  it('curseNot, relicNot, integrityBelow, lockedTypeForFinding and nextOfferHasDangerMin', () => {
    expect(matches({ curseNot: 'vendor_freeze' }, ctx(run()))).toBe(true);
    expect(matches({ curseNot: 'vendor_freeze' }, ctx(run({ curses: [{ curseId: 'vendor_freeze', tier: 1 }] })))).toBe(false);
    expect(matches({ relicNot: 'circuit_breaker' }, ctx(run({ relics: ['circuit_breaker'] })))).toBe(false);
    expect(matches({ integrityBelow: 10 }, ctx(run({ integrity: { value: 91, max: 100 } })))).toBe(false);
    expect(matches({ integrityBelow: 10 }, ctx(run({ integrity: { value: 90, max: 100 } })))).toBe(true);
    expect(matches({ lockedTypeForFinding: true }, ctx(run({ lockedForFinding: ['cache_redis'] })))).toBe(true);
    expect(matches({ lockedTypeForFinding: true }, ctx(run()))).toBe(false);
    expect(matches({ nextOfferHasDangerMin: 4 }, ctx(run({ nextOfferMaxDanger: 4 })))).toBe(true);
    expect(matches({ nextOfferHasDangerMin: 4 }, ctx(run({ nextOfferMaxDanger: 3 })))).toBe(false);
  });

  it('run predicates are false without run state', () => {
    expect(matches({ curseNot: 'vendor_freeze' }, buildPrereqContext(START))).toBe(false);
  });

  it('every boon on offer does something: nothing without an effect is in the draw', () => {
    expect(getBoon('load_test')).toBeUndefined();
    expect(getBoon('dark_mode')).toBeUndefined();
  });
});
