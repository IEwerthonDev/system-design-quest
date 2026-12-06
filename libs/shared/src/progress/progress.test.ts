import { describe, expect, it } from 'vitest';
import { getProblem, listProblems } from '../problems/index';
import type { Problem } from '../schema/problem';
import { ARCHIVED_PROBLEM_IDS } from '../problems/archive';
import {
  ACHIEVEMENT_IDS,
  applyProgressEvent,
  emptyProgress,
  mergeProgress,
  migrateV1,
  sanitizeProgress,
  SWIFT_INTERVIEW_MS,
  totalXp,
  type ProgressEvent,
  type ProgressState,
} from './progress';
import { levelOf, levelThreshold, questXp } from './xp';
import { INTERVIEW_TIME_LIMIT_MS, parseGameMode } from '../schema/judge';

const shortener = getProblem('url-shortener')!;
let clock = 0;
const at = () => new Date(Date.UTC(2026, 11, 1) + (clock += 1000)).toISOString();

function judged(problem: Problem, verdict: 'PASS' | 'PARTIAL' | 'FAIL', score: number, extra: Partial<Extract<ProgressEvent, { kind: 'judged' }>> = {}): ProgressEvent {
  return { kind: 'judged', problem, result: { verdict, score }, mode: 'study', findings: [], locale: 'pt-BR', at: at(), ...extra };
}

function questOnly(s: ProgressState) {
  return Object.fromEntries(Object.entries(s.quests).map(([k, q]) => [k, q.bestXp]));
}

describe('XP rules (F3)', () => {
  it('AC1: PASS 85 on an easy quest, first time → 85 quest XP', () => {
    const out = applyProgressEvent(emptyProgress(), judged(shortener, 'PASS', 85, { findings: [{ code: 'SPOF' }] }));
    expect(out.state.quests['url-shortener']!.bestXp).toBe(85);
    expect(out.breakdown.find((l) => l.key === 'quest')?.amount).toBe(85);
    expect(out.xpGained - out.breakdown.filter((l) => l.key === 'achievement').reduce((s, l) => s + l.amount, 0)).toBe(85);
  });

  it('AC2: only improvement counts; never negative, best stays', () => {
    const first = applyProgressEvent(emptyProgress(), judged(shortener, 'PASS', 85, { findings: [{ code: 'SPOF' }] })).state;
    const better = applyProgressEvent(first, judged(shortener, 'PASS', 90, { findings: [{ code: 'SPOF' }] }));
    expect(better.xpGained).toBe(5);
    expect(better.breakdown).toContainEqual({ key: 'alreadyEarned', amount: -85 });
    const worse = applyProgressEvent(first, judged(shortener, 'PASS', 80, { findings: [{ code: 'SPOF' }] }));
    expect(worse.xpGained).toBe(0);
    expect(worse.state.quests['url-shortener']!.bestXp).toBe(85);
  });

  it('PARTIAL is worth 0.6×; FAIL is worth nothing', () => {
    expect(questXp({ problem: shortener, verdict: 'PARTIAL', score: 75 }).xp).toBe(45);
    expect(questXp({ problem: shortener, verdict: 'FAIL', score: 60 }).xp).toBe(0);
    expect(questXp({ problem: getProblem('ticketmaster')!, verdict: 'PASS', score: 100 }).xp).toBe(350);
  });

  it('AC3 (AD-066): interview mode is worth +25% within its 45 minutes, nothing past them', () => {
    expect(questXp({ problem: shortener, verdict: 'PASS', score: 100, interviewElapsedMs: 10 * 60_000 }).xp).toBe(125);
    expect(questXp({ problem: shortener, verdict: 'PASS', score: 100, interviewElapsedMs: INTERVIEW_TIME_LIMIT_MS }).xp).toBe(125);
    expect(questXp({ problem: shortener, verdict: 'PASS', score: 100, interviewElapsedMs: INTERVIEW_TIME_LIMIT_MS + 1 }).xp).toBe(100);
    expect(questXp({ problem: shortener, verdict: 'PASS', score: 100 }).xp).toBe(100);
  });

  it('only interview attempts get the clock bonus; practice with a time does not', () => {
    const study = applyProgressEvent(emptyProgress(), judged(shortener, 'PASS', 100, { elapsedMs: 60_000 }));
    expect(study.breakdown.some((l) => l.key === 'interview')).toBe(false);
    const interview = applyProgressEvent(emptyProgress(), judged(shortener, 'PASS', 100, { mode: 'interview', elapsedMs: 30 * 60_000 }));
    expect(interview.breakdown).toContainEqual({ key: 'interview', amount: 25 });
    expect(interview.state.quests['url-shortener']!.modes).toEqual(['interview']);
  });

  it('swift: an interview passed in half its clock (22:30), never a PARTIAL or a slower one', () => {
    expect(applyProgressEvent(emptyProgress(), judged(shortener, 'PASS', 90, { mode: 'interview', elapsedMs: SWIFT_INTERVIEW_MS })).unlocked).toContain('swift');
    expect(applyProgressEvent(emptyProgress(), judged(shortener, 'PASS', 90, { mode: 'interview', elapsedMs: SWIFT_INTERVIEW_MS + 1 })).unlocked).not.toContain('swift');
    expect(applyProgressEvent(emptyProgress(), judged(shortener, 'PARTIAL', 75, { mode: 'interview', elapsedMs: 60_000 })).unlocked).not.toContain('swift');
    expect(applyProgressEvent(emptyProgress(), judged(shortener, 'PASS', 90, { elapsedMs: 60_000 })).unlocked).not.toContain('swift');
  });

  it('records saved as speedrun before AD-066 still load and merge, as interview attempts', () => {
    const old = emptyProgress();
    old.quests['url-shortener'] = { problemId: 'url-shortener', bestScore: 90, bestVerdict: 'PASS', bestXp: 150, updatedAt: '2026-01-01T00:00:00.000Z', modes: ['speedrun' as never, 'study'], locales: ['pt-BR'] };
    old.achievements.swift = '2026-01-01T00:00:00.000Z';
    const clean = sanitizeProgress(JSON.parse(JSON.stringify(old)))!;
    expect(clean.quests['url-shortener']!.modes).toEqual(['interview', 'study']);
    expect(clean.quests['url-shortener']!.bestXp).toBe(150);
    expect(clean.achievements.swift).toBe('2026-01-01T00:00:00.000Z');
    expect(mergeProgress(old, clean).quests['url-shortener']!.modes).toEqual(['interview', 'study']);
  });

  it('budget quest at ≤ 85% of the cap earns +10% and light_purse', () => {
    const limiter = getProblem('rate-limiter')!;
    const out = applyProgressEvent(emptyProgress(), judged(limiter, 'PASS', 90, { result: { verdict: 'PASS', score: 90, budget: { costUsd: 800, capUsd: 1000, status: 'under', penalty: 0 } } }));
    expect(out.breakdown).toContainEqual({ key: 'budget', amount: 10 });
    expect(out.unlocked).toContain('light_purse');
  });

  it('AC4: Fibonacci ×100 levels', () => {
    expect(levelOf(299).level).toBe(3);
    expect(levelOf(300).level).toBe(4);
    expect(levelOf(5500).level).toBe(10);
    expect([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(levelThreshold)).toEqual([100, 200, 300, 500, 800, 1300, 2100, 3400, 5500, 8900, 14400]);
    expect(levelOf(0)).toMatchObject({ level: 1, title: 'apprentice', floor: 0, next: 100 });
    expect(levelOf(735)).toMatchObject({ level: 5, title: 'architect' });
    expect(levelOf(9000).title).toBe('legend');
  });

  it('AC8: achievements unlock once; replaying the same event adds no XP', () => {
    const e = judged(shortener, 'PASS', 96);
    const first = applyProgressEvent(emptyProgress(), e);
    expect(first.unlocked).toEqual(expect.arrayContaining(['first_seal', 'flawless', 'no_spof']));
    const again = applyProgressEvent(first.state, e);
    expect(again.xpGained).toBe(0);
    expect(again.unlocked).toEqual([]);
    expect(totalXp(again.state)).toBe(totalXp(first.state));
  });

  it('cartographer, chaos_tamer, polyglot and incident achievements', () => {
    let s = applyProgressEvent(emptyProgress(), { kind: 'compared', at: at() }).state;
    expect(s.achievements.cartographer).toBeDefined();
    for (const id of ['instance_crash', 'cpu_spike', 'cache_stampede', 'network_partition', 'high_latency'] as const) {
      s = applyProgressEvent(s, { kind: 'resilience', eventId: id, verdict: 'SURVIVED', at: at() }).state;
    }
    expect(s.achievements.chaos_tamer).toBeDefined();
    s = applyProgressEvent(s, judged(shortener, 'FAIL', 40, { locale: 'en' })).state;
    s = applyProgressEvent(s, judged(shortener, 'FAIL', 40)).state;
    expect(s.achievements.polyglot).toBeDefined();
    const inc = applyProgressEvent(s, { kind: 'incident', key: 'url-shortener|instance_crash', grade: 'A', postmortemGrade: 'S', at: at() });
    expect(inc.unlocked).toEqual(expect.arrayContaining(['survivor', 'scribe']));
    expect(inc.state.incidents['url-shortener|instance_crash']!.xp).toBe(90 + 50);
    const replay = applyProgressEvent(inc.state, { kind: 'incident', key: 'url-shortener|instance_crash', grade: 'B', at: at() });
    expect(replay.xpGained).toBe(0);
  });

  it('acts unlock when every non-archived quest of a tier is PASS', () => {
    let s = emptyProgress();
    for (const p of listProblems().filter((x) => x.difficulty === 'easy' && !ARCHIVED_PROBLEM_IDS.includes(x.id as never))) s = applyProgressEvent(s, judged(p, 'PASS', 80)).state;
    expect(s.achievements.act_1).toBeDefined();
    expect(s.achievements.act_2).toBeUndefined();
  });
});

function mulberry(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomState(rand: () => number): ProgressState {
  const s = emptyProgress();
  const ids = ['url-shortener', 'pastebin', 'rate-limiter', 'youtube'];
  const iso = () => new Date(Date.UTC(2026, 0, 1) + Math.floor(rand() * 1e9)).toISOString();
  for (const id of ids) {
    if (rand() < 0.5) continue;
    const verdict = (['PASS', 'PARTIAL', 'FAIL'] as const)[Math.floor(rand() * 3)]!;
    s.quests[id] = {
      problemId: id,
      bestScore: Math.floor(rand() * 101),
      bestVerdict: verdict,
      bestXp: Math.floor(rand() * 300),
      updatedAt: iso(),
      modes: rand() < 0.5 ? ['study'] : ['interview', 'study'],
      locales: rand() < 0.5 ? ['pt-BR'] : ['en'],
      ...(rand() < 0.5 ? { firstPassAt: iso() } : {}),
    };
  }
  for (const key of ['a|x', 'b|y']) {
    if (rand() < 0.5) s.incidents[key] = { key, bestGrade: (['S', 'A', 'B', 'C', 'D'] as const)[Math.floor(rand() * 5)]!, xp: Math.floor(rand() * 170), updatedAt: iso() };
  }
  for (const id of ACHIEVEMENT_IDS) if (rand() < 0.3) s.achievements[id] = iso();
  s.counters = { comparisons: Math.floor(rand() * 4), survivedEvents: rand() < 0.5 ? ['instance_crash'] : [] };
  return s;
}

describe('mergeProgress (AC5)', () => {
  it('is commutative, associative and idempotent over seeded random states', () => {
    const rand = mulberry(42);
    for (let i = 0; i < 60; i++) {
      const a = randomState(rand);
      const b = randomState(rand);
      const c = randomState(rand);
      expect(mergeProgress(a, b)).toEqual(mergeProgress(b, a));
      expect(mergeProgress(mergeProgress(a, b), c)).toEqual(mergeProgress(a, mergeProgress(b, c)));
      expect(mergeProgress(a, a)).toEqual(mergeProgress(a, emptyProgress()));
      const ab = mergeProgress(a, b);
      expect(mergeProgress(ab, ab)).toEqual(ab);
    }
  });

  it('keeps the max bestXp and the earliest unlockedAt', () => {
    const a = emptyProgress();
    const b = emptyProgress();
    a.quests.q = { problemId: 'q', bestScore: 80, bestVerdict: 'PASS', bestXp: 80, updatedAt: '2026-01-02T00:00:00.000Z', modes: ['study'], locales: ['pt-BR'] };
    b.quests.q = { ...a.quests.q, bestXp: 120, updatedAt: '2026-01-01T00:00:00.000Z' };
    a.achievements.first_seal = '2026-03-01T00:00:00.000Z';
    b.achievements.first_seal = '2026-02-01T00:00:00.000Z';
    const m = mergeProgress(a, b);
    expect(m.quests.q!.bestXp).toBe(120);
    expect(m.achievements.first_seal).toBe('2026-02-01T00:00:00.000Z');
  });
});

describe('migrateV1 (AC6) and sanitizeProgress', () => {
  it('turns completions into quest records with XP from score and verdict', () => {
    const s = migrateV1({ completions: { 'url-shortener': { verdict: 'PASS', score: 88 } } });
    expect(s.quests['url-shortener']!.bestXp).toBe(88);
    expect(s.quests['url-shortener']!.bestVerdict).toBe('PASS');
  });

  it('drops a bogus xp field, rejects bad shapes and oversized states', () => {
    const s = applyProgressEvent(emptyProgress(), judged(shortener, 'PASS', 85)).state;
    const clean = sanitizeProgress({ ...s, xp: 999_999 });
    expect(clean).toEqual(s);
    expect(sanitizeProgress({ ...s, v: 1 })).toBeNull();
    expect(sanitizeProgress({ ...s, quests: { x: { problemId: 'y' } } })).toBeNull();
    const many = emptyProgress();
    for (let i = 0; i < 201; i++) many.quests[`q${i}`] = { problemId: `q${i}`, bestScore: 1, bestVerdict: 'FAIL', bestXp: 0, updatedAt: '2026-01-01T00:00:00.000Z', modes: [], locales: [] };
    expect(sanitizeProgress(many)).toBeNull();
  });
});

describe('parseGameMode (AD-066)', () => {
  it('keeps the three mission modes, opens an old speedrun as an interview and refuses the rest', () => {
    expect(parseGameMode('study')).toBe('study');
    expect(parseGameMode('interview')).toBe('interview');
    expect(parseGameMode('sandbox')).toBe('sandbox');
    expect(parseGameMode('speedrun')).toBe('interview');
    expect(parseGameMode('rogue')).toBeNull();
    expect(parseGameMode(undefined)).toBeNull();
  });
});
