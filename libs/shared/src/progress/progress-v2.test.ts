import { describe, expect, it } from 'vitest';
import { getProblem } from '../problems/index';
import { ARCHIVED_PROBLEM_IDS, V2_MISSION_IDS, legacyDifficulty } from '../problems/archive';
import {
  ACHIEVEMENT_IDS,
  ACHIEVEMENT_XP,
  applyProgressEvent,
  emptyProgress,
  mergeProgress,
  migrateMissionsV2,
  missionTrack,
  nextMission,
  sanitizeProgress,
  totalXp,
  type AchievementId,
  type ProgressState,
  type QuestRecord,
} from './progress';

const T0 = '2026-11-01T00:00:00.000Z';
const NOW = '2026-12-05T12:00:00.000Z';

function q(problemId: string, bestVerdict: QuestRecord['bestVerdict'], bestScore: number, bestXp: number, extra: Partial<QuestRecord> = {}): QuestRecord {
  return { problemId, bestScore, bestVerdict, bestXp, updatedAt: T0, modes: ['study'], locales: ['pt-BR'], ...(bestVerdict === 'PASS' ? { firstPassAt: T0 } : {}), ...(bestVerdict === 'PASS' && bestScore >= 80 ? { sealed: true } : {}), ...extra };
}

function profile(quests: QuestRecord[], achievements: AchievementId[] = [], incidents = 0): ProgressState {
  const s = emptyProgress();
  for (const r of quests) s.quests[r.problemId] = r;
  for (const id of achievements) s.achievements[id] = T0;
  for (let i = 0; i < incidents; i++) s.incidents[`k${i}|instance_crash`] = { key: `k${i}|instance_crash`, bestGrade: 'A', xp: 90, updatedAt: T0 };
  return s;
}

const PROFILES: Record<string, ProgressState> = {
  empty: emptyProgress(),
  newcomer: profile([q('url-shortener', 'PASS', 85, 85)], ['first_seal', 'no_spof']),
  keptOnly: profile([q('url-shortener', 'PASS', 90, 90), q('rate-limiter', 'PARTIAL', 75, 90), q('chat-system', 'PASS', 82, 164)], ['first_seal'], 1),
  archiveVeteran: profile([q('pastebin', 'PASS', 88, 98), q('youtube', 'PARTIAL', 72, 86), q('url-shortener', 'PASS', 95, 95)], ['first_seal', 'flawless', 'light_purse'], 2),
  rideVeteran: profile([q('uber-ride', 'PASS', 81, 162), q('instagram', 'FAIL', 40, 0)], ['first_seal', 'cartographer']),
  archiveFailsOnly: profile([q('ticketmaster', 'FAIL', 30, 0), q('google-docs', 'PARTIAL', 70, 147)], ['polyglot'], 3),
};

describe('archive lists (MISSOES-V2 §6.1)', () => {
  it('23 archived ids, unique, disjoint from the 5 v2 missions, with their pre-v2 difficulty', () => {
    expect(ARCHIVED_PROBLEM_IDS).toHaveLength(23);
    expect(new Set(ARCHIVED_PROBLEM_IDS).size).toBe(23);
    expect(V2_MISSION_IDS).toEqual(['url-shortener', 'rate-limiter', 'chat-system', 'news-feed', 'delivery-app']);
    for (const id of V2_MISSION_IDS) expect(ARCHIVED_PROBLEM_IDS).not.toContain(id);
    for (const id of [...ARCHIVED_PROBLEM_IDS, 'url-shortener', 'rate-limiter', 'chat-system', 'news-feed']) {
      const p = getProblem(id);
      if (p) expect(legacyDifficulty(id)).toBe(p.difficulty);
    }
  });
});

describe('migrateMissionsV2 (§6.2)', () => {
  for (const [name, before] of Object.entries(PROFILES)) {
    it(`${name}: total XP before = after, nothing lost, idempotent`, () => {
      const { state, unlocked } = migrateMissionsV2(before, NOW);
      const gained = unlocked.reduce((sum, id) => sum + ACHIEVEMENT_XP[id], 0);
      expect(totalXp(state) - gained).toBe(totalXp(before));
      expect(Object.keys(state.quests).sort()).toEqual(Object.keys(before.quests).sort());
      for (const [id, r] of Object.entries(before.quests)) {
        expect(state.quests[id]).toMatchObject({ bestXp: r.bestXp, bestScore: r.bestScore, bestVerdict: r.bestVerdict });
        expect(state.quests[id]!.legacy).toBe(ARCHIVED_PROBLEM_IDS.includes(id as never) ? true : undefined);
      }
      for (const [id, atOld] of Object.entries(before.achievements)) expect(state.achievements[id as AchievementId]).toBe(atOld);
      expect(state.incidents).toEqual(before.incidents);
      const again = migrateMissionsV2(state, '2027-01-01T00:00:00.000Z');
      expect(again.state).toEqual(state);
      expect(again.unlocked).toEqual([]);
    });
  }

  it('veteran (25 XP) only for a seal in the Archive; without one the total is strictly equal', () => {
    expect(migrateMissionsV2(PROFILES.archiveVeteran!, NOW).unlocked).toContain('veteran');
    expect(migrateMissionsV2(PROFILES.rideVeteran!, NOW).unlocked).toContain('veteran');
    for (const name of ['empty', 'newcomer', 'keptOnly', 'archiveFailsOnly']) {
      const { state, unlocked } = migrateMissionsV2(PROFILES[name]!, NOW);
      expect(unlocked).toEqual([]);
      expect(totalXp(state)).toBe(totalXp(PROFILES[name]!));
    }
  });

  it('a judged event on an archived mission changes nothing and gives no XP', () => {
    const before = migrateMissionsV2(PROFILES.archiveVeteran!, NOW).state;
    const out = applyProgressEvent(before, { kind: 'judged', problem: getProblem('pastebin')!, result: { verdict: 'PASS', score: 100 }, mode: 'study', findings: [], locale: 'en', at: NOW });
    expect(out.xpGained).toBe(0);
    expect(out.state).toBe(before);
  });
});

describe('v2 XP lines (§3.1)', () => {
  it('star, follow-up and estimate pay once each, by difficulty; caps per mission', () => {
    let s = emptyProgress();
    const star = (problemId: string, starId: string) => applyProgressEvent(s, { kind: 'star', problemId, starId, at: NOW });
    let out = star('url-shortener', 'b1');
    expect(out.xpGained).toBe(15);
    expect(out.breakdown).toEqual([{ key: 'star', amount: 15, detail: 'b1' }]);
    s = out.state;
    expect(star('url-shortener', 'b1').xpGained).toBe(0);
    for (const id of ['b2', 'b3', 'b4']) s = star('url-shortener', id).state;
    expect(s.quests['url-shortener']!.stars).toHaveLength(3);
    expect(s.achievements.constellation).toBe(NOW);
    out = applyProgressEvent(s, { kind: 'followUp', problemId: 'delivery-app', followUpId: 'q1', at: NOW });
    expect(out.breakdown[0]).toEqual({ key: 'followUp', amount: 35, detail: 'q1' });
    s = out.state;
    out = applyProgressEvent(s, { kind: 'estimate', problemId: 'chat-system', at: NOW });
    expect(out.breakdown).toEqual([{ key: 'estimate', amount: 5 }]);
    s = out.state;
    expect(applyProgressEvent(s, { kind: 'estimate', problemId: 'chat-system', at: NOW }).xpGained).toBe(0);
    expect(totalXp(s)).toBe(45 + 35 + 5 + ACHIEVEMENT_XP.constellation);
  });

  it('bonus XP stays apart from the seal: a better seal later still pays its full improvement', () => {
    let s = applyProgressEvent(emptyProgress(), { kind: 'star', problemId: 'url-shortener', starId: 'b1', at: NOW }).state;
    const judged = applyProgressEvent(s, { kind: 'judged', problem: getProblem('url-shortener')!, result: { verdict: 'PASS', score: 90 }, mode: 'study', findings: [{ code: 'SPOF' }], locale: 'pt-BR', at: NOW });
    expect(judged.breakdown.find((l) => l.key === 'quest')?.amount).toBe(90);
    expect(judged.breakdown.some((l) => l.key === 'alreadyEarned')).toBe(false);
    s = judged.state;
    expect(s.quests['url-shortener']!.stars).toEqual(['b1']);
  });

  it('bonus events on archived or unknown ids are ignored', () => {
    const s = emptyProgress();
    expect(applyProgressEvent(s, { kind: 'star', problemId: 'pastebin', starId: 'x', at: NOW }).state).toBe(s);
    expect(applyProgressEvent(s, { kind: 'followUp', problemId: 'nope', followUpId: 'x', at: NOW }).state).toBe(s);
  });

  it('a level-3 hint blocks unaided; full_sky and interviewer need all 15', () => {
    let s = emptyProgress();
    for (const id of V2_MISSION_IDS) s.quests[id] = q(id, 'PASS', 90, 90);
    s.quests['news-feed']!.hintL3 = true;
    s = applyProgressEvent(s, { kind: 'compared', at: NOW }).state;
    expect(s.achievements.unaided).toBeUndefined();
    let t = emptyProgress();
    for (const id of V2_MISSION_IDS) t.quests[id] = q(id, 'PASS', 90, 90, { stars: ['a', 'b', 'c'], followUps: ['1', '2', '3'] });
    t = applyProgressEvent(t, { kind: 'hint', problemId: 'url-shortener', level: 1, at: NOW }).state;
    expect(t.achievements).toMatchObject({ unaided: NOW, full_sky: NOW, interviewer: NOW, constellation: NOW });
    t = applyProgressEvent(t, { kind: 'hint', problemId: 'url-shortener', level: 3, at: NOW }).state;
    expect(t.quests['url-shortener']!.hintL3).toBe(true);
    expect(t.achievements.unaided).toBe(NOW);
  });

  it('24 achievements (18 + 6 of the Ultimato); the 13 originals keep their XP', () => {
    expect(ACHIEVEMENT_IDS).toHaveLength(24);
    expect(ACHIEVEMENT_XP).toMatchObject({ first_seal: 25, act_3: 100, polyglot: 25, constellation: 50, full_sky: 150, unaided: 75, interviewer: 100, veteran: 25 });
  });
});

describe('mission track (§3.2, §6.2 items 4–5)', () => {
  const open = (s: ProgressState) => missionTrack(s).filter((m) => m.open).map((m) => m.id);

  it('linear for new players', () => {
    expect(open(emptyProgress())).toEqual(['url-shortener']);
    expect(nextMission(emptyProgress())).toBe('url-shortener');
    const s = profile([q('url-shortener', 'PASS', 85, 85)]);
    expect(open(s)).toEqual(['url-shortener', 'rate-limiter']);
    expect(nextMission(s)).toBe('rate-limiter');
    const all = profile(V2_MISSION_IDS.map((id) => q(id, 'PASS', 90, 90)));
    expect(nextMission(all)).toBeNull();
  });

  it('veterans: old easy seal opens F2, old medium opens M1 and M2, ride/delivery opens D1', () => {
    const easy = missionTrack(profile([q('pastebin', 'PASS', 80, 80)]));
    expect(easy.find((m) => m.id === 'rate-limiter')).toMatchObject({ open: true, veteran: true });
    expect(open(profile([q('youtube', 'PASS', 80, 160)]))).toEqual(['url-shortener', 'chat-system', 'news-feed']);
    const d1 = missionTrack(PROFILES.rideVeteran!).find((m) => m.id === 'delivery-app')!;
    expect(d1).toMatchObject({ open: true, veteran: true, sealed: false, requires: 'news-feed', tier: 'D1', difficulty: 'hard' });
    expect(open(profile([q('doordash-delivery', 'PARTIAL', 75, 157)]))).toEqual(['url-shortener']);
  });
});

describe('merge and sync of the new fields', () => {
  function seeded(seed: number) {
    return () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
  }

  function randomV2(rand: () => number): ProgressState {
    const s = emptyProgress();
    for (const id of [...V2_MISSION_IDS, 'pastebin', 'uber-ride']) {
      if (rand() < 0.4) continue;
      const pick = <T,>(xs: T[]) => xs.filter(() => rand() < 0.5);
      s.quests[id] = q(id, (['PASS', 'PARTIAL', 'FAIL'] as const)[Math.floor(rand() * 3)]!, Math.floor(rand() * 101), Math.floor(rand() * 300), {
        updatedAt: new Date(Date.UTC(2026, 0, 1) + Math.floor(rand() * 1e9)).toISOString(),
        ...(rand() < 0.5 ? { stars: pick(['a', 'b', 'c']).sort() } : {}),
        ...(rand() < 0.5 ? { followUps: pick(['1', '2', '3']).sort() } : {}),
        ...(rand() < 0.3 ? { estimateOk: true } : {}),
        ...(rand() < 0.3 ? { hintL3: true } : {}),
        ...(id === 'pastebin' || id === 'uber-ride' ? { legacy: true as const } : {}),
      });
      if (s.quests[id]!.stars?.length === 0) delete s.quests[id]!.stars;
      if (s.quests[id]!.followUps?.length === 0) delete s.quests[id]!.followUps;
    }
    for (const id of ACHIEVEMENT_IDS) if (rand() < 0.2) s.achievements[id] = T0;
    return s;
  }

  it('merge stays commutative, associative and idempotent with stars, follow-ups and flags', () => {
    const rand = seeded(7);
    for (let i = 0; i < 60; i++) {
      const a = randomV2(rand);
      const b = randomV2(rand);
      const c = randomV2(rand);
      expect(mergeProgress(a, b)).toEqual(mergeProgress(b, a));
      expect(mergeProgress(mergeProgress(a, b), c)).toEqual(mergeProgress(a, mergeProgress(b, c)));
      expect(mergeProgress(a, a)).toEqual(a);
    }
  });

  it('union of stars, OR of estimateOk/hintL3 across devices; old achievements survive the merge', () => {
    const a = profile([q('url-shortener', 'PASS', 90, 90, { stars: ['a'], hintL3: true })], ['act_1']);
    const b = profile([q('url-shortener', 'PARTIAL', 70, 42, { stars: ['b'], estimateOk: true })], ['veteran']);
    const m = mergeProgress(a, b);
    expect(m.quests['url-shortener']).toMatchObject({ stars: ['a', 'b'], estimateOk: true, hintL3: true, bestXp: 90 });
    expect(Object.keys(m.achievements).sort()).toEqual(['act_1', 'veteran']);
  });

  it('sanitizeProgress round-trips the new fields and rejects bad ones', () => {
    const s = profile([q('url-shortener', 'PASS', 90, 90, { stars: ['a', 'b'], followUps: ['1'], estimateOk: true, hintL3: true })], ['constellation']);
    expect(sanitizeProgress(s)).toEqual(s);
    const bad = (extra: Record<string, unknown>) => sanitizeProgress({ ...s, quests: { 'url-shortener': { ...s.quests['url-shortener'], ...extra } } });
    expect(bad({ stars: ['a', 'b', 'c', 'd'] })).toBeNull();
    expect(bad({ followUps: [1] })).toBeNull();
    expect(bad({ estimateOk: 'yes' })).toBeNull();
  });

  it('sanitizeProgress accepts archived records, marks them legacy and drops v2 bonuses on them', () => {
    const s = profile([q('pastebin', 'PASS', 88, 98, { stars: ['a'], estimateOk: true }), q('url-shortener', 'PASS', 90, 90, { legacy: true })], ['veteran']);
    const clean = sanitizeProgress(s)!;
    expect(clean.quests.pastebin).toEqual(q('pastebin', 'PASS', 88, 98, { legacy: true }));
    expect(clean.quests['url-shortener']!.legacy).toBeUndefined();
    expect(clean.achievements.veteran).toBe(T0);
    for (const id of ARCHIVED_PROBLEM_IDS) expect(sanitizeProgress(profile([q(id, 'FAIL', 10, 0)]))!.quests[id]!.legacy).toBe(true);
  });
});
