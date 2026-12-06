import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENT_IDS,
  ACHIEVEMENT_XP,
  PROGRESS_LIMITS,
  ROGUE_ACHIEVEMENT_IDS,
  applyProgressEvent,
  emptyProgress,
  mergeProgress,
  sanitizeProgress,
  totalXp,
  type ProgressEvent,
  type ProgressState,
  type RogueRecord,
} from './progress';
import { rogueXp } from './xp';

const AT = '2026-12-05T12:00:00.000Z';

function run(over: Partial<Extract<ProgressEvent, { kind: 'rogue' }>> = {}): ProgressEvent {
  return { kind: 'rogue', runKey: 'seed:42:v2', result: 'cashout', cleanRounds: 3, woundedRounds: 1, activeCurses: 1, at: AT, ...over };
}

describe('Ultimato XP (RG-10.2)', () => {
  it('min(300, 20 × clean + 10 × wounded + 100 on victory)', () => {
    expect(rogueXp(3, 1, false)).toBe(70);
    expect(rogueXp(8, 2, true)).toBe(280);
    expect(rogueXp(10, 0, true)).toBe(300);
    expect(rogueXp(0, 0, false)).toBe(0);
  });

  it('a run adds its XP to the total; the same runKey only pays the improvement', () => {
    const first = applyProgressEvent(emptyProgress(), run());
    expect(first.breakdown[0]).toEqual({ key: 'rogue', amount: 70, detail: 'cashout' });
    const runXp = first.xpGained - first.unlocked.reduce((s, id) => s + ACHIEVEMENT_XP[id], 0);
    expect(runXp).toBe(70);
    expect(totalXp(first.state)).toBe(first.xpGained);

    const same = applyProgressEvent(first.state, run());
    expect(same.xpGained).toBe(0);
    expect(same.breakdown).toContainEqual({ key: 'alreadyEarned', amount: -70 });

    const better = applyProgressEvent(first.state, run({ cleanRounds: 5 }));
    expect(better.xpGained).toBe(40);
    expect(better.state.rogue!['seed:42:v2']).toMatchObject({ bestXp: 110, bestResult: 'cashout' });

    const other = applyProgressEvent(first.state, run({ runKey: 'daily:2026-12-05' }));
    expect(other.state.rogue!['daily:2026-12-05']!.bestXp).toBe(70);
  });

  it('a worse result never lowers the record', () => {
    const won = applyProgressEvent(emptyProgress(), run({ result: 'victory', cleanRounds: 9, woundedRounds: 1 })).state;
    const broke = applyProgressEvent(won, run({ result: 'broken', cleanRounds: 1, woundedRounds: 2 }));
    expect(broke.xpGained).toBe(0);
    expect(broke.state.rogue!['seed:42:v2']).toMatchObject({ bestXp: 290, bestResult: 'victory' });
  });

  it('ignores a malformed runKey', () => {
    const out = applyProgressEvent(emptyProgress(), run({ runKey: 'free:abc' }));
    expect(out).toMatchObject({ xpGained: 0, unlocked: [] });
    expect(out.state.rogue).toBeUndefined();
  });
});

describe('Ultimato achievements (RG-10.3)', () => {
  it('cash out, daily, victory, ten clean rounds and victory with four curses', () => {
    expect(applyProgressEvent(emptyProgress(), run()).unlocked).toEqual(['rogue_cashout']);
    expect(applyProgressEvent(emptyProgress(), run({ runKey: 'daily:2026-12-05', result: 'broken' })).unlocked).toEqual(['rogue_daily']);
    expect(applyProgressEvent(emptyProgress(), run({ result: 'victory', cleanRounds: 8, woundedRounds: 2, activeCurses: 3 })).unlocked).toEqual(['rogue_victory']);
    expect(applyProgressEvent(emptyProgress(), run({ result: 'victory', cleanRounds: 10, woundedRounds: 0, activeCurses: 4 })).unlocked).toEqual([
      'rogue_flawless',
      'rogue_stack',
      'rogue_victory',
    ]);
    expect(applyProgressEvent(emptyProgress(), run({ result: 'broken', activeCurses: 4 })).unlocked).toEqual([]);
  });

  it('Asceta (design §13.9): a victory that turned down every Bênção, with at least 2 offered, gives 50 XP', () => {
    expect(ACHIEVEMENT_XP.rogue_ascetic).toBe(50);
    expect(applyProgressEvent(emptyProgress(), run({ result: 'victory', cleanRounds: 8, woundedRounds: 2, boonOffers: 2, boonsPicked: 0 })).unlocked).toEqual(['rogue_ascetic', 'rogue_victory']);
    expect(applyProgressEvent(emptyProgress(), run({ result: 'victory', cleanRounds: 8, woundedRounds: 2, boonOffers: 3, boonsPicked: 1 })).unlocked).toEqual(['rogue_victory']);
    expect(applyProgressEvent(emptyProgress(), run({ result: 'victory', cleanRounds: 8, woundedRounds: 2, boonOffers: 1, boonsPicked: 0 })).unlocked).toEqual(['rogue_victory']);
    expect(applyProgressEvent(emptyProgress(), run({ result: 'victory', cleanRounds: 8, woundedRounds: 2 })).unlocked).toEqual(['rogue_victory']);
    expect(applyProgressEvent(emptyProgress(), run({ result: 'cashout', boonOffers: 3, boonsPicked: 0 })).unlocked).toEqual(['rogue_cashout']);
  });

  it('unlock once, with 25 to 100 XP each, and show in the public grid with the rest (AD-067)', () => {
    const once = applyProgressEvent(emptyProgress(), run()).state;
    expect(applyProgressEvent(once, run({ runKey: 'seed:7:v2' })).unlocked).toEqual([]);
    for (const id of ROGUE_ACHIEVEMENT_IDS) {
      expect(ACHIEVEMENT_XP[id]).toBeGreaterThanOrEqual(25);
      expect(ACHIEVEMENT_XP[id]).toBeLessThanOrEqual(100);
      expect(ACHIEVEMENT_IDS).toContain(id);
    }
  });
});

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomRogue(rand: () => number): ProgressState {
  const s = emptyProgress();
  const iso = () => new Date(Date.UTC(2026, 11, 1) + Math.floor(rand() * 1e9)).toISOString();
  const runs: Record<string, RogueRecord> = {};
  for (const key of ['daily:2026-12-04', 'daily:2026-12-05', 'seed:1:v2', 'seed:99:v2']) {
    if (rand() < 0.5) continue;
    runs[key] = { runKey: key, bestXp: Math.floor(rand() * 301), bestResult: (['victory', 'cashout', 'broken'] as const)[Math.floor(rand() * 3)]!, updatedAt: iso() };
  }
  if (Object.keys(runs).length) s.rogue = runs;
  for (const id of ROGUE_ACHIEVEMENT_IDS) if (rand() < 0.3) s.achievements[id] = iso();
  return s;
}

describe('mergeProgress and sanitizeProgress with the rogue block (RG-10.4)', () => {
  it('merge is commutative, associative and idempotent over seeded random states', () => {
    const rand = seeded(2026);
    for (let i = 0; i < 80; i++) {
      const a = randomRogue(rand);
      const b = randomRogue(rand);
      const c = randomRogue(rand);
      expect(mergeProgress(a, b)).toEqual(mergeProgress(b, a));
      expect(mergeProgress(mergeProgress(a, b), c)).toEqual(mergeProgress(a, mergeProgress(b, c)));
      expect(mergeProgress(a, a)).toEqual(a);
      expect(sanitizeProgress(mergeProgress(a, b))).toEqual(mergeProgress(a, b));
    }
  });

  it('merge keeps the max XP and the best result of each runKey', () => {
    const a = emptyProgress();
    const b = emptyProgress();
    a.rogue = { 'seed:1:v2': { runKey: 'seed:1:v2', bestXp: 200, bestResult: 'cashout', updatedAt: AT } };
    b.rogue = { 'seed:1:v2': { runKey: 'seed:1:v2', bestXp: 120, bestResult: 'victory', updatedAt: '2026-12-06T00:00:00.000Z' } };
    expect(mergeProgress(a, b).rogue!['seed:1:v2']).toEqual({ runKey: 'seed:1:v2', bestXp: 200, bestResult: 'victory', updatedAt: '2026-12-06T00:00:00.000Z' });
  });

  it('an old state without the block is still valid and stays without it', () => {
    const old = emptyProgress();
    expect(sanitizeProgress(old)).toEqual(old);
    expect(sanitizeProgress(old)!.rogue).toBeUndefined();
  });

  it('rejects bad records and recomputes the total from the records', () => {
    const s = applyProgressEvent(emptyProgress(), run()).state;
    expect(sanitizeProgress({ ...s, xp: 1e6 })).toEqual(s);
    const bad = (rec: Record<string, unknown>) => sanitizeProgress({ ...s, rogue: { 'seed:42:v2': { ...s.rogue!['seed:42:v2'], ...rec } } });
    expect(bad({ bestXp: 301 })).toBeNull();
    expect(bad({ bestResult: 'draw' })).toBeNull();
    expect(bad({ runKey: 'seed:1:v2' })).toBeNull();
    expect(sanitizeProgress({ ...s, rogue: [] })).toBeNull();
    expect(sanitizeProgress({ ...s, rogue: { 'hack:1': { runKey: 'hack:1', bestXp: 1, bestResult: 'cashout', updatedAt: AT } } })).toBeNull();
  });

  it('accepts up to 200 runs and keeps the 200 best of a longer history instead of dropping the state', () => {
    const s = emptyProgress();
    s.rogue = {};
    for (let i = 0; i < PROGRESS_LIMITS.rogue + 5; i++) s.rogue[`seed:${i}:v2`] = { runKey: `seed:${i}:v2`, bestXp: i, bestResult: 'broken', updatedAt: AT };
    const clean = sanitizeProgress(s)!;
    expect(Object.keys(clean.rogue!)).toHaveLength(PROGRESS_LIMITS.rogue);
    expect(clean.rogue!['seed:0:v2']).toBeUndefined();
    expect(clean.rogue![`seed:${PROGRESS_LIMITS.rogue + 4}:v2`]).toBeDefined();
  });
});
