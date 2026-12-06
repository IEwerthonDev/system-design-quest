import { describe, expect, it } from 'vitest';
import { getProblem } from '../problems/index';
import { applyProgressEvent, emptyProgress, mergeProgress, missionTrack, nextMission, nextMissionAfter, sanitizeProgress, type ProgressState, type QuestRecord } from './progress';
import { goalShare, isQuestSealed, isSealed, sealGap, type GoalTally } from './seal';
import { BASE_XP, questXp } from './xp';

const AT = '2026-12-06T10:00:00.000Z';
const ALL: GoalTally = { objective: true, met: 5, total: 5 };
const TWO_OPEN: GoalTally = { objective: true, met: 3, total: 5 };
const NONE: GoalTally = { objective: false, met: 0, total: 5 };

function judged(state: ProgressState, id: string, verdict: 'PASS' | 'PARTIAL' | 'FAIL', score: number, goals: GoalTally | null) {
  return applyProgressEvent(state, {
    kind: 'judged',
    problem: getProblem(id)!,
    result: { verdict, score },
    mode: 'study',
    findings: [],
    locale: 'pt-BR',
    goals,
    at: AT,
  });
}

describe('one seal rule (AD-067): PASS, score ≥ 80, objective and every goal', () => {
  it('isSealed needs all three on the same submission', () => {
    expect(isSealed({ verdict: 'PASS', score: 85, goals: ALL })).toBe(true);
    expect(isSealed({ verdict: 'PASS', score: 85, goals: TWO_OPEN })).toBe(false);
    expect(isSealed({ verdict: 'PASS', score: 85, goals: { ...ALL, objective: false } })).toBe(false);
    expect(isSealed({ verdict: 'PARTIAL', score: 78, goals: ALL })).toBe(false);
    expect(isSealed({ verdict: 'PASS', score: 79, goals: ALL })).toBe(false);
    expect(isSealed({ verdict: 'PASS', score: 90, goals: null })).toBe(true);
  });

  it('sealGap says exactly what is missing and when it is "almost"', () => {
    expect(sealGap({ verdict: 'PARTIAL', score: 74, goals: ALL })).toMatchObject({ sealed: false, almost: true, needsPass: true, scoreShort: 6, goalsOpen: 0, objectiveOpen: false });
    expect(sealGap({ verdict: 'PASS', score: 88, goals: TWO_OPEN })).toMatchObject({ almost: true, needsPass: false, scoreShort: 0, goalsOpen: 2 });
    expect(sealGap({ verdict: 'PARTIAL', score: 74, goals: TWO_OPEN })).toMatchObject({ almost: false, goalsOpen: 2, scoreShort: 6 });
    expect(sealGap({ verdict: 'FAIL', score: 40, goals: ALL }).almost).toBe(false);
    expect(sealGap({ verdict: 'PASS', score: 90, goals: ALL })).toMatchObject({ sealed: true, almost: false });
  });

  it('a PARTIAL with every goal does not seal, open the next mission or give first_seal', () => {
    const out = judged(emptyProgress(), 'url-shortener', 'PARTIAL', 76, ALL);
    expect(out.state.quests['url-shortener']!.sealed).toBe(false);
    expect(out.unlocked).not.toContain('first_seal');
    expect(missionTrack(out.state).find((m) => m.id === 'rate-limiter')!.open).toBe(false);
  });

  it('a PASS with open goals does not seal; a later sealed submission does, and the seal sticks', () => {
    const pass = judged(emptyProgress(), 'url-shortener', 'PASS', 92, TWO_OPEN);
    expect(isQuestSealed(pass.state.quests['url-shortener'])).toBe(false);
    expect(nextMission(pass.state)).toBe('url-shortener');
    const sealedRun = judged(pass.state, 'url-shortener', 'PASS', 84, ALL);
    expect(sealedRun.state.quests['url-shortener']!.sealed).toBe(true);
    expect(sealedRun.unlocked).toContain('first_seal');
    expect(missionTrack(sealedRun.state).find((m) => m.id === 'rate-limiter')!.open).toBe(true);
    const worse = judged(sealedRun.state, 'url-shortener', 'PARTIAL', 70, NONE);
    expect(worse.state.quests['url-shortener']!.sealed).toBe(true);
  });

  it('records saved before the rule keep the seal their PASS gave them (grandfathered)', () => {
    const old: QuestRecord = { problemId: 'url-shortener', bestScore: 85, bestVerdict: 'PASS', bestXp: 85, updatedAt: AT, modes: ['study'], locales: ['pt-BR'], firstPassAt: AT };
    const s = emptyProgress();
    s.quests['url-shortener'] = old;
    expect(isQuestSealed(old)).toBe(true);
    expect(missionTrack(s).find((m) => m.id === 'rate-limiter')!.open).toBe(true);
    expect(isQuestSealed({ ...old, bestVerdict: 'PARTIAL' })).toBe(false);
    const again = judged(s, 'url-shortener', 'PASS', 90, TWO_OPEN);
    expect(again.state.quests['url-shortener']!.sealed).toBe(true);
  });

  it('sanitize keeps `sealed`, rejects a non-boolean, and merge keeps any seal', () => {
    const sealedState = judged(emptyProgress(), 'url-shortener', 'PASS', 90, ALL).state;
    const openState = judged(emptyProgress(), 'url-shortener', 'PASS', 95, TWO_OPEN).state;
    expect(sanitizeProgress(sealedState)!.quests['url-shortener']!.sealed).toBe(true);
    expect(sanitizeProgress({ ...openState, quests: { 'url-shortener': { ...openState.quests['url-shortener']!, sealed: 'yes' } } })).toBeNull();
    expect(mergeProgress(openState, sealedState).quests['url-shortener']!.sealed).toBe(true);
    expect(mergeProgress(sealedState, openState).quests['url-shortener']!.sealed).toBe(true);
    expect(mergeProgress(openState, openState).quests['url-shortener']!.sealed).toBe(false);
  });
});

describe('mission XP counts the goals (AD-067, C2)', () => {
  const easy = { difficulty: 'easy' as const };
  it('half for verdict × score, half scaled by objective + goals met', () => {
    expect(questXp({ problem: easy, verdict: 'PASS', score: 100, goals: ALL }).xp).toBe(BASE_XP.easy);
    expect(questXp({ problem: easy, verdict: 'PASS', score: 100, goals: NONE }).xp).toBe(BASE_XP.easy / 2);
    const partial = questXp({ problem: easy, verdict: 'PASS', score: 100, goals: TWO_OPEN });
    expect(partial.xp).toBe(50 + Math.round(50 * (4 / 6)));
    expect(partial.lines.map((l) => l.key)).toEqual(['quest', 'goals']);
    expect(partial.lines[1]!.detail).toBe('4/6');
  });

  it('each goal met adds XP; quests without goals keep the old formula', () => {
    let last = -1;
    for (let met = 0; met <= 5; met++) {
      const xp = questXp({ problem: easy, verdict: 'PASS', score: 90, goals: { objective: true, met, total: 5 } }).xp;
      expect(xp).toBeGreaterThan(last);
      last = xp;
    }
    expect(questXp({ problem: easy, verdict: 'PASS', score: 90 }).xp).toBe(90);
    expect(goalShare(null)).toBe(1);
  });

  it('a judged event with goals records the reduced XP', () => {
    expect(judged(emptyProgress(), 'url-shortener', 'PASS', 100, NONE).state.quests['url-shortener']!.bestXp).toBe(50);
  });
});

describe('next mission after a verdict uses the v2 track (C3)', () => {
  it('never points to a locked mission and skips the current one', () => {
    expect(nextMissionAfter(emptyProgress(), 'url-shortener')).toBeNull();
    expect(nextMissionAfter(emptyProgress(), null)).toBe('url-shortener');
    const f1 = judged(emptyProgress(), 'url-shortener', 'PASS', 90, ALL).state;
    expect(nextMissionAfter(f1, 'url-shortener')).toBe('rate-limiter');
    const f1Open = judged(emptyProgress(), 'url-shortener', 'PASS', 90, TWO_OPEN).state;
    expect(nextMissionAfter(f1Open, 'url-shortener')).toBeNull();
  });
});
