import { describe, expect, it } from 'vitest';
import { getProblem } from '../problems/index';
import { ARCHIVED_PROBLEM_DIFFICULTY, ARCHIVED_PROBLEM_IDS, V2_MISSION_IDS } from '../problems/archive';
import {
  ACHIEVEMENT_IDS,
  ACHIEVEMENT_XP,
  applyProgressEvent,
  emptyProgress,
  mergeProgress,
  missionTrack,
  nextMission,
  sanitizeProgress,
  settleAchievements,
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
  archiveSeals: profile([q('pastebin', 'PASS', 88, 98), q('youtube', 'PARTIAL', 72, 86), q('url-shortener', 'PASS', 95, 95)], ['first_seal', 'flawless', 'light_purse'], 2),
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
      if (p && ARCHIVED_PROBLEM_IDS.includes(id as never)) expect(ARCHIVED_PROBLEM_DIFFICULTY[id as keyof typeof ARCHIVED_PROBLEM_DIFFICULTY]).toBe(p.difficulty);
    }
  });
});

describe('settleAchievements (load and merge)', () => {
  for (const [name, before] of Object.entries(PROFILES)) {
    it(`${name}: records untouched, old unlocks kept, only XP of new unlocks added, idempotent`, () => {
      const { state, unlocked } = settleAchievements(before, NOW);
      const gained = unlocked.reduce((sum, id) => sum + ACHIEVEMENT_XP[id], 0);
      expect(totalXp(state) - gained).toBe(totalXp(before));
      expect(state.quests).toEqual(before.quests);
      for (const [id, atOld] of Object.entries(before.achievements)) expect(state.achievements[id as AchievementId]).toBe(atOld);
      for (const id of unlocked) expect(state.achievements[id]).toBe(NOW);
      const again = settleAchievements(state, '2027-01-01T00:00:00.000Z');
      expect(again.state).toEqual(state);
      expect(again.unlocked).toEqual([]);
    });
  }

  it('two devices that each sealed part of the track earn act_1 once merged', () => {
    const a = profile([q('url-shortener', 'PASS', 90, 90)], ['first_seal']);
    const b = profile([q('rate-limiter', 'PASS', 90, 90)], ['first_seal']);
    expect(settleAchievements(a, NOW).unlocked).toEqual([]);
    expect(settleAchievements(b, NOW).unlocked).toEqual([]);
    expect(settleAchievements(mergeProgress(a, b), NOW).unlocked).toEqual(['act_1']);
  });

  it('a judged event on an archived mission changes nothing and gives no XP', () => {
    const before = PROFILES.archiveSeals!;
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
    for (const id of ['b2', 'b3', 'plan', 'b5']) s = star('url-shortener', id).state;
    expect(s.quests['url-shortener']!.stars).toHaveLength(4);
    expect(s.achievements.constellation).toBe(NOW);
    out = applyProgressEvent(s, { kind: 'followUp', problemId: 'delivery-app', followUpId: 'q1', at: NOW });
    expect(out.breakdown[0]).toEqual({ key: 'followUp', amount: 35, detail: 'q1' });
    s = out.state;
    out = applyProgressEvent(s, { kind: 'estimate', problemId: 'chat-system', at: NOW });
    expect(out.breakdown).toEqual([{ key: 'estimate', amount: 5 }]);
    s = out.state;
    expect(applyProgressEvent(s, { kind: 'estimate', problemId: 'chat-system', at: NOW }).xpGained).toBe(0);
    expect(totalXp(s)).toBe(60 + 35 + 5 + ACHIEVEMENT_XP.constellation);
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

  it('a level-3 hint blocks unaided; full_sky and interviewer need all 20 (AD-114: + the planning star)', () => {
    let s = emptyProgress();
    for (const id of V2_MISSION_IDS) s.quests[id] = q(id, 'PASS', 90, 90);
    s.quests['news-feed']!.hintL3 = true;
    s = applyProgressEvent(s, { kind: 'compared', at: NOW }).state;
    expect(s.achievements.unaided).toBeUndefined();
    let t = emptyProgress();
    for (const id of V2_MISSION_IDS) t.quests[id] = q(id, 'PASS', 90, 90, { stars: ['a', 'b', 'c', 'plan'], followUps: ['1', '2', '3'] });
    t = applyProgressEvent(t, { kind: 'hint', problemId: 'url-shortener', level: 1, at: NOW }).state;
    expect(t.achievements).toMatchObject({ unaided: NOW, full_sky: NOW, interviewer: NOW, constellation: NOW });
    t = applyProgressEvent(t, { kind: 'hint', problemId: 'url-shortener', level: 3, at: NOW }).state;
    expect(t.quests['url-shortener']!.hintL3).toBe(true);
    expect(t.achievements.unaided).toBe(NOW);
  });

  it('23 achievements (17 + 6 of the Ultimato); the originals keep their XP', () => {
    expect(ACHIEVEMENT_IDS).toHaveLength(23);
    expect(ACHIEVEMENT_IDS).not.toContain('veteran');
    expect(ACHIEVEMENT_XP).toMatchObject({ first_seal: 25, act_3: 100, polyglot: 25, constellation: 50, full_sky: 150, unaided: 75, interviewer: 100 });
  });
});

describe('mission track (§3.2)', () => {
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

  it('linear for everyone: seals in the Archive open nothing', () => {
    expect(open(profile([q('pastebin', 'PASS', 80, 80), q('youtube', 'PASS', 80, 160), q('uber-ride', 'PASS', 81, 162)]))).toEqual(['url-shortener']);
    const d1 = missionTrack(emptyProgress()).find((m) => m.id === 'delivery-app')!;
    expect(d1).toEqual({ id: 'delivery-app', tier: 'D1', difficulty: 'hard', requires: 'news-feed', open: false, sealed: false });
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
    const b = profile([q('url-shortener', 'PARTIAL', 70, 42, { stars: ['b'], estimateOk: true })], ['polyglot']);
    const m = mergeProgress(a, b);
    expect(m.quests['url-shortener']).toMatchObject({ stars: ['a', 'b'], estimateOk: true, hintL3: true, bestXp: 90 });
    expect(Object.keys(m.achievements).sort()).toEqual(['act_1', 'polyglot']);
  });

  it('sanitizeProgress round-trips the new fields and rejects bad ones', () => {
    const s = profile([q('url-shortener', 'PASS', 90, 90, { stars: ['a', 'b'], followUps: ['1'], estimateOk: true, hintL3: true })], ['constellation']);
    expect(sanitizeProgress(s)).toEqual(s);
    const bad = (extra: Record<string, unknown>) => sanitizeProgress({ ...s, quests: { 'url-shortener': { ...s.quests['url-shortener'], ...extra } } });
    expect(bad({ stars: ['a', 'b', 'c', 'plan', 'e'] })).toBeNull();
    expect(bad({ followUps: [1] })).toBeNull();
    expect(bad({ estimateOk: 'yes' })).toBeNull();
  });

  it('sanitizeProgress refuses a record that is not one of the five missions, and the retired veteran achievement', () => {
    expect(sanitizeProgress(profile([q('pastebin', 'PASS', 88, 98)]))).toBeNull();
    const s = profile([q('url-shortener', 'PASS', 88, 98)]);
    expect(sanitizeProgress(s)).toEqual(s);
    expect(sanitizeProgress({ ...s, achievements: { veteran: T0 } })).toBeNull();
  });
});
