import { describe, expect, it } from 'vitest';
import { dailySeed, isUtcDate, parseSeed, utcDay } from './daily';
import { hash32, stream, weightedSampleWithoutReplacement } from './rng';
import { SIMULATION_ENGINE_VERSION } from '../simulation/engine-version';
import { CURRENT_RULES_ID, getRuleset, isCrossroadsRound, isRetiredRuleset, roundCapUsd, roundRps, ROGUE_RULES_V3 } from './rules';

function take(rng: () => number, n: number): number[] {
  return Array.from({ length: n }, () => rng());
}

describe('ruleset', () => {
  it('grows the load 1.45× per round, rounded to 50 RPS', () => {
    expect([1, 2, 3, 4, 5, 10].map((r) => roundRps(r))).toEqual([1000, 1450, 2100, 3050, 4400, 28350]);
  });

  it('sets the cost ceiling at 300 + 0.35 × rps plus the treasure won', () => {
    expect(roundCapUsd(1, 0)).toBe(650);
    expect(roundCapUsd(4, 0)).toBe(1367.5);
    expect(roundCapUsd(4, 300)).toBe(1667.5);
  });

  it('opens a crossroads at the end of rounds 2, 4, 6 and 8 only', () => {
    expect(Array.from({ length: 10 }, (_, i) => i + 1).filter((r) => isCrossroadsRound(r))).toEqual([2, 4, 6, 8]);
  });

  it('starts with six unlocked types and finds rulesets by id', () => {
    expect(ROGUE_RULES_V3.startUnlocked).toHaveLength(6);
    expect(getRuleset('v3')).toBe(ROGUE_RULES_V3);
    expect(getRuleset('v9')).toBeNull();
    expect(getRuleset('v2')).toBeNull();
    expect(isRetiredRuleset('v2')).toBe(true);
    expect(isRetiredRuleset(CURRENT_RULES_ID)).toBe(false);
    expect(getRuleset('__proto__')).toBeNull();
  });
});

describe('a ruleset is tied to the engine it was published with', () => {
  it('the current ruleset runs on the current engine, so an engine change that moves results needs a new ruleset id', () => {
    expect(getRuleset(CURRENT_RULES_ID)!.engine).toBe(SIMULATION_ENGINE_VERSION);
    expect(SIMULATION_ENGINE_VERSION).toBe(3);
  });
});

describe('random streams', () => {
  it('repeats the same sequence for the same seed and parts, and differs across names and parts', () => {
    expect(take(stream(42, 'offer', 3), 5)).toEqual(take(stream(42, 'offer', 3), 5));
    expect(take(stream(42, 'offer', 3), 5)).not.toEqual(take(stream(42, 'strike', 3), 5));
    expect(take(stream(42, 'offer', 3), 5)).not.toEqual(take(stream(42, 'offer', 4), 5));
    expect(take(stream(43, 'offer', 3), 5)).not.toEqual(take(stream(42, 'offer', 3), 5));
  });

  it('hashes strings to uint32', () => {
    for (const s of ['', 'a', 'sdq', '2026-12-05']) {
      const h = hash32(s);
      expect(Number.isInteger(h) && h >= 0 && h <= 0xffffffff).toBe(true);
    }
  });

  it('samples without replacement and never picks a zero weight', () => {
    const rng = stream(7, 'offer', 1);
    for (let i = 0; i < 50; i++) {
      const hand = weightedSampleWithoutReplacement(['a', 'b', 'c', 'd'], [10, 0, 5, 1], 3, rng);
      expect(new Set(hand).size).toBe(hand.length);
      expect(hand).not.toContain('b');
    }
  });
});

describe('daily seed', () => {
  it('is stable for a UTC day and changes the next day', () => {
    expect(dailySeed('2026-12-05')).toBe(2271287176);
    expect(dailySeed('2026-12-06')).not.toBe(dailySeed('2026-12-05'));
  });

  it('takes the day from the UTC clock, not the local one', () => {
    expect(utcDay(new Date('2026-12-05T23:30:00-03:00'))).toBe('2026-12-06');
    expect(isUtcDate('2026-12-05')).toBe(true);
    expect(isUtcDate('2026-02-30')).toBe(false);
    expect(isUtcDate('05/12/2026')).toBe(false);
  });
});

describe('parseSeed', () => {
  it('accepts a decimal uint32 and rejects anything else', () => {
    expect(parseSeed('123')).toBe(123);
    expect(parseSeed(' 4294967295 ')).toBe(4294967295);
    expect(parseSeed(0)).toBe(0);
    for (const bad of ['4294967296', '-1', '1.5', 'abc', '', '0x10', null, undefined, 1e20]) expect(parseSeed(bad)).toBeNull();
  });
});
