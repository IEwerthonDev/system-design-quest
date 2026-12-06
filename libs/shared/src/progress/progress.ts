import type { ArchitectureFinding } from '../schema/architecture-graph';
import { INTERVIEW_TIME_LIMIT_MS, parseGameMode, type GameMode, type JudgeResult, type Verdict } from '../schema/judge';
import type { Difficulty, Locale, Problem } from '../schema/problem';
import type { ChaosEventId } from '../resilience/failure-catalog';
import type { RunResult } from '../rogue/score';
import { listProblems, getProblem } from '../problems/index';
import {
  isArchivedProblemId,
  isV2MissionId,
  legacyDifficulty,
  V2_MISSION_DIFFICULTY,
  V2_MISSION_IDS,
  V2_MISSION_TIER,
  type V2MissionId,
  type V2MissionTier,
} from '../problems/archive';
import {
  bestGrade,
  bestVerdict,
  ESTIMATE_XP,
  FOLLOW_UP_XP,
  FOLLOW_UPS_PER_MISSION,
  gradeAtLeast,
  incidentXp,
  INCIDENT_GRADE_XP,
  POSTMORTEM_GRADE_XP,
  questXp,
  rogueXp,
  ROGUE_XP_CAP,
  STAR_XP,
  STARS_PER_MISSION,
  type IncidentGrade,
  type XpLine,
} from './xp';
import { isQuestSealed, isSealed, type GoalTally } from './seal';

export type AchievementId =
  | 'first_seal'
  | 'no_spof'
  | 'light_purse'
  | 'act_1'
  | 'act_2'
  | 'act_3'
  | 'swift'
  | 'flawless'
  | 'cartographer'
  | 'survivor'
  | 'scribe'
  | 'chaos_tamer'
  | 'polyglot'
  | 'constellation'
  | 'full_sky'
  | 'unaided'
  | 'interviewer'
  | 'veteran'
  | 'rogue_cashout'
  | 'rogue_victory'
  | 'rogue_daily'
  | 'rogue_flawless'
  | 'rogue_stack'
  | 'rogue_ascetic';

/** `swift` (id kept from the Speedrun days so saved progress stays valid): an interview passed in half its clock. */
export const SWIFT_INTERVIEW_MS = INTERVIEW_TIME_LIMIT_MS / 2;

export const ACHIEVEMENT_XP: Record<AchievementId, number> = {
  first_seal: 25,
  no_spof: 50,
  light_purse: 50,
  act_1: 75,
  act_2: 100,
  act_3: 100,
  swift: 50,
  flawless: 75,
  cartographer: 25,
  survivor: 50,
  scribe: 50,
  chaos_tamer: 75,
  polyglot: 25,
  constellation: 50,
  full_sky: 150,
  unaided: 75,
  interviewer: 100,
  veteran: 25,
  rogue_cashout: 25,
  rogue_victory: 100,
  rogue_daily: 50,
  rogue_flawless: 100,
  rogue_stack: 75,
  rogue_ascetic: 50,
};

/** Ultimato achievements (RG-10.3); the Ultimato is open from the start (AD-067), so they show with the rest. */
export const ROGUE_ACHIEVEMENT_IDS: readonly AchievementId[] = ['rogue_cashout', 'rogue_victory', 'rogue_daily', 'rogue_flawless', 'rogue_stack', 'rogue_ascetic'];

export const ACHIEVEMENT_IDS = Object.keys(ACHIEVEMENT_XP) as AchievementId[];

/** Clean rounds of `rogue_flawless` and curses held at victory of `rogue_stack`. */
export const ROGUE_FLAWLESS_ROUNDS = 10;
export const ROGUE_STACK_CURSES = 4;
/** `rogue_ascetic` (design §13.9): a victory that turned down every Bênção offered, with at least this many offers. */
export const ROGUE_ASCETIC_OFFERS = 2;

export interface QuestRecord {
  problemId: string;
  bestScore: number;
  bestVerdict: Verdict;
  bestXp: number;
  firstPassAt?: string;
  updatedAt: string;
  modes: GameMode[];
  locales: Locale[];
  /** Ids of the mission bonuses (stars) earned; v2 missions only. */
  stars?: string[];
  /** Ids of the interviewer follow-ups answered; v2 missions only. */
  followUps?: string[];
  estimateOk?: boolean;
  /** A level-3 hint was opened on this mission (blocks `unaided`). */
  hintL3?: boolean;
  /** Record of a mission that moved to the Archive (read-only, no new XP). */
  legacy?: true;
  /** A submission met the seal rule (`isSealed`, AD-067). Absent on records saved before it: see `isQuestSealed`. */
  sealed?: boolean;
}

export interface IncidentRecord {
  key: string;
  bestGrade: IncidentGrade;
  xp: number;
  updatedAt: string;
}

export interface RogueRecord {
  /** `daily:AAAA-MM-DD` or `seed:<seed>:<rules>`. */
  runKey: string;
  bestXp: number;
  bestResult: RunResult;
  updatedAt: string;
}

export interface ProgressState {
  v: 2;
  quests: Record<string, QuestRecord>;
  incidents: Record<string, IncidentRecord>;
  /** Ultimato runs by runKey; absent until the first run (design §10). */
  rogue?: Record<string, RogueRecord>;
  achievements: Partial<Record<AchievementId, string>>;
  counters: { comparisons: number; survivedEvents: ChaosEventId[] };
}

export type ProgressEvent =
  | {
      kind: 'judged';
      problem: Problem;
      result: Pick<JudgeResult, 'verdict' | 'score' | 'budget'>;
      mode: GameMode;
      elapsedMs?: number;
      findings: Pick<ArchitectureFinding, 'code'>[];
      locale: Locale;
      /** Objective and goals met on the submitted drawing (v2 missions); absent for quests without goals. */
      goals?: GoalTally | null;
      at: string;
    }
  | { kind: 'compared'; at: string }
  | { kind: 'incident'; key: string; grade: IncidentGrade; postmortemGrade?: IncidentGrade; at: string }
  | { kind: 'resilience'; eventId: ChaosEventId; verdict: string; at: string }
  | { kind: 'star'; problemId: string; starId: string; at: string }
  | { kind: 'followUp'; problemId: string; followUpId: string; at: string }
  | { kind: 'estimate'; problemId: string; at: string }
  | { kind: 'hint'; problemId: string; level: 1 | 2 | 3; at: string }
  | {
      kind: 'rogue';
      runKey: string;
      result: RunResult;
      cleanRounds: number;
      woundedRounds: number;
      /** Curses held when the run ended (one per crossroads). */
      activeCurses: number;
      /** Bênção offers seen and boons taken in the run (`rogue_ascetic`). */
      boonOffers?: number;
      boonsPicked?: number;
      at: string;
    };

export interface ProgressOutcome {
  state: ProgressState;
  xpGained: number;
  breakdown: XpLine[];
  unlocked: AchievementId[];
}

export function emptyProgress(): ProgressState {
  return { v: 2, quests: {}, incidents: {}, achievements: {}, counters: { comparisons: 0, survivedEvents: [] } };
}

/** Records saved before AD-066 say `speedrun`; they count as interview attempts. */
function normalizeModes(modes: readonly unknown[]): GameMode[] {
  return union([], modes.map((m) => parseGameMode(m)).filter((m): m is GameMode => m !== null));
}

function union<T extends string>(a: readonly T[], b: readonly T[]): T[] {
  return [...new Set([...a, ...b])].sort();
}

function minIso(a?: string, b?: string): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return a <= b ? a : b;
}

function maxIso(a: string, b: string): string {
  return a >= b ? a : b;
}

function actComplete(state: ProgressState, difficulty: Difficulty): boolean {
  const ids = listProblems()
    .filter((p) => p.difficulty === difficulty && !isArchivedProblemId(p.id))
    .map((p) => p.id);
  return ids.length > 0 && ids.every((id) => isQuestSealed(state.quests[id]));
}

/** Achievements whose condition holds now; `trigger` adds the event-only ones. */
function earnedAchievements(state: ProgressState, trigger: AchievementId[]): AchievementId[] {
  const out = new Set<AchievementId>(trigger);
  if (Object.values(state.quests).some((q) => isQuestSealed(q))) out.add('first_seal');
  if (actComplete(state, 'easy')) out.add('act_1');
  if (actComplete(state, 'medium')) out.add('act_2');
  if (actComplete(state, 'hard')) out.add('act_3');
  if (Object.values(state.quests).some((q) => isQuestSealed(q) && q.bestScore >= 95)) out.add('flawless');
  if (Object.values(state.quests).some((q) => q.locales.includes('en') && q.locales.includes('pt-BR'))) out.add('polyglot');
  if (state.counters.comparisons > 0) out.add('cartographer');
  if (state.counters.survivedEvents.length >= 5) out.add('chaos_tamer');
  const quests = Object.values(state.quests);
  if (quests.some((q) => isQuestSealed(q) && isArchivedProblemId(q.problemId))) out.add('veteran');
  const v2 = V2_MISSION_IDS.map((id) => state.quests[id]);
  if (v2.some((q) => (q?.stars?.length ?? 0) >= STARS_PER_MISSION)) out.add('constellation');
  if (v2.every((q) => (q?.stars?.length ?? 0) >= STARS_PER_MISSION)) out.add('full_sky');
  if (v2.every((q) => (q?.followUps?.length ?? 0) >= FOLLOW_UPS_PER_MISSION)) out.add('interviewer');
  if (v2.every((q) => isQuestSealed(q) && !q!.hintL3)) out.add('unaided');
  return [...out];
}

function unlock(state: ProgressState, ids: AchievementId[], at: string): { state: ProgressState; unlocked: AchievementId[]; lines: XpLine[] } {
  const fresh = ids.filter((id) => !state.achievements[id]).sort();
  if (fresh.length === 0) return { state, unlocked: [], lines: [] };
  const achievements = { ...state.achievements };
  for (const id of fresh) achievements[id] = at;
  return {
    state: { ...state, achievements },
    unlocked: fresh,
    lines: fresh.map((id) => ({ key: 'achievement' as const, amount: ACHIEVEMENT_XP[id], detail: id })),
  };
}

/** Applies one event: records best results, awards only improvement (no farming), unlocks achievements once. */
export function applyProgressEvent(s: ProgressState, e: ProgressEvent): ProgressOutcome {
  let state: ProgressState = { ...s, counters: { ...s.counters } };
  const breakdown: XpLine[] = [];
  let questGain = 0;
  const trigger: AchievementId[] = [];

  if (e.kind === 'judged' && isArchivedProblemId(e.problem.id)) {
    return { state: s, xpGained: 0, breakdown: [], unlocked: [] };
  }
  if ((e.kind === 'star' || e.kind === 'followUp' || e.kind === 'estimate' || e.kind === 'hint') && !isV2MissionId(e.problemId)) {
    return { state: s, xpGained: 0, breakdown: [], unlocked: [] };
  }

  if (e.kind === 'star' || e.kind === 'followUp' || e.kind === 'estimate' || e.kind === 'hint') {
    const id = e.problemId as V2MissionId;
    const prev = state.quests[id] ?? blankQuest(id, e.at);
    const before = questBonusXp(prev);
    let next: QuestRecord = prev;
    if (e.kind === 'star') next = { ...prev, stars: union(prev.stars ?? [], [e.starId]).slice(0, STARS_PER_MISSION) };
    else if (e.kind === 'followUp') next = { ...prev, followUps: union(prev.followUps ?? [], [e.followUpId]).slice(0, FOLLOW_UPS_PER_MISSION) };
    else if (e.kind === 'estimate') next = { ...prev, estimateOk: true };
    else if (e.level === 3) next = { ...prev, hintL3: true };
    if (next !== prev) {
      next = { ...next, updatedAt: maxIso(prev.updatedAt, e.at) };
      state = { ...state, quests: { ...state.quests, [id]: next } };
    }
    questGain = questBonusXp(next) - before;
    if (questGain > 0) breakdown.push({ key: e.kind as 'star' | 'followUp' | 'estimate', amount: questGain, ...(e.kind === 'star' ? { detail: e.starId } : e.kind === 'followUp' ? { detail: e.followUpId } : {}) });
  } else if (e.kind === 'judged') {
    const budgetRatio = e.result.budget && e.result.budget.capUsd > 0 ? e.result.budget.costUsd / e.result.budget.capUsd : null;
    const mode = parseGameMode(e.mode) ?? 'study';
    const interviewElapsedMs = mode === 'interview' && e.elapsedMs != null ? e.elapsedMs : null;
    const goals = e.goals ?? null;
    const { xp, lines } = questXp({ problem: e.problem, verdict: e.result.verdict, score: e.result.score, interviewElapsedMs, budgetRatio, goals });
    const prev = state.quests[e.problem.id];
    const prevBest = prev?.bestXp ?? 0;
    const pass = e.result.verdict === 'PASS';
    const sealedNow = isSealed({ verdict: e.result.verdict, score: e.result.score, goals });
    const record: QuestRecord = {
      ...v2Extras(prev ?? {}, {}),
      problemId: e.problem.id,
      bestScore: Math.max(prev?.bestScore ?? 0, e.result.score),
      bestVerdict: prev ? bestVerdict(prev.bestVerdict, e.result.verdict) : e.result.verdict,
      bestXp: Math.max(prevBest, xp),
      updatedAt: prev ? maxIso(prev.updatedAt, e.at) : e.at,
      modes: union(prev?.modes ?? [], [mode]),
      locales: union(prev?.locales ?? [], [e.locale]),
      ...(pass || prev?.firstPassAt ? { firstPassAt: minIso(prev?.firstPassAt, pass ? e.at : undefined) } : {}),
      sealed: isQuestSealed(prev) || sealedNow,
    };
    state = { ...state, quests: { ...state.quests, [e.problem.id]: record } };
    questGain = Math.max(0, xp - prevBest);
    if (xp > 0) {
      breakdown.push(...lines);
      if (prevBest > 0) breakdown.push({ key: 'alreadyEarned', amount: -Math.min(prevBest, xp) });
    }
    if (sealedNow && !e.findings.some((f) => f.code === 'SPOF')) trigger.push('no_spof');
    if (sealedNow && budgetRatio != null && budgetRatio <= 0.85) trigger.push('light_purse');
    if (sealedNow && interviewElapsedMs != null && interviewElapsedMs <= SWIFT_INTERVIEW_MS) trigger.push('swift');
  } else if (e.kind === 'compared') {
    state.counters = { ...state.counters, comparisons: state.counters.comparisons + 1 };
  } else if (e.kind === 'resilience') {
    if (e.verdict === 'SURVIVED') {
      state.counters = { ...state.counters, survivedEvents: union(state.counters.survivedEvents, [e.eventId]) };
    }
  } else if (e.kind === 'incident') {
    const xp = incidentXp(e.grade, e.postmortemGrade);
    const prev = state.incidents[e.key];
    const record: IncidentRecord = {
      key: e.key,
      bestGrade: prev ? bestGrade(prev.bestGrade, e.grade) : e.grade,
      xp: Math.max(prev?.xp ?? 0, xp),
      updatedAt: prev ? maxIso(prev.updatedAt, e.at) : e.at,
    };
    state = { ...state, incidents: { ...state.incidents, [e.key]: record } };
    questGain = Math.max(0, xp - (prev?.xp ?? 0));
    breakdown.push({ key: 'incident', amount: INCIDENT_GRADE_XP[e.grade], detail: e.grade });
    if (e.postmortemGrade) breakdown.push({ key: 'postmortem', amount: POSTMORTEM_GRADE_XP[e.postmortemGrade], detail: e.postmortemGrade });
    if (prev && prev.xp > 0) breakdown.push({ key: 'alreadyEarned', amount: -Math.min(prev.xp, xp) });
    if (gradeAtLeast(e.grade, 'A')) trigger.push('survivor');
    if (e.postmortemGrade && gradeAtLeast(e.postmortemGrade, 'A')) trigger.push('scribe');
  } else if (e.kind === 'rogue') {
    if (!isRogueRunKey(e.runKey) || !RUN_RESULTS.has(e.result)) return { state: s, xpGained: 0, breakdown: [], unlocked: [] };
    const victory = e.result === 'victory';
    const xp = rogueXp(e.cleanRounds, e.woundedRounds, victory);
    const runs = state.rogue ?? {};
    const prev = runs[e.runKey];
    const record: RogueRecord = {
      runKey: e.runKey,
      bestXp: Math.max(prev?.bestXp ?? 0, xp),
      bestResult: prev ? bestRunResult(prev.bestResult, e.result) : e.result,
      updatedAt: prev ? maxIso(prev.updatedAt, e.at) : e.at,
    };
    const next = capRogue({ ...runs, [e.runKey]: record });
    state = { ...state, rogue: next };
    questGain = Math.max(0, rogueTotal(next) - rogueTotal(runs));
    if (xp > 0) breakdown.push({ key: 'rogue', amount: xp, detail: e.result });
    if (prev && prev.bestXp > 0 && xp > 0) breakdown.push({ key: 'alreadyEarned', amount: -Math.min(prev.bestXp, xp) });
    if (e.result === 'cashout') trigger.push('rogue_cashout');
    if (victory) trigger.push('rogue_victory');
    if (e.runKey.startsWith('daily:')) trigger.push('rogue_daily');
    if (e.cleanRounds >= ROGUE_FLAWLESS_ROUNDS) trigger.push('rogue_flawless');
    if (victory && e.activeCurses >= ROGUE_STACK_CURSES) trigger.push('rogue_stack');
    if (victory && (e.boonOffers ?? 0) >= ROGUE_ASCETIC_OFFERS && (e.boonsPicked ?? 0) === 0) trigger.push('rogue_ascetic');
  }

  const unlocked = unlock(state, earnedAchievements(state, trigger), e.at);
  breakdown.push(...unlocked.lines);
  const achievementGain = unlocked.lines.reduce((sum, l) => sum + l.amount, 0);
  return { state: unlocked.state, xpGained: questGain + achievementGain, breakdown, unlocked: unlocked.unlocked };
}

function blankQuest(problemId: string, at: string): QuestRecord {
  return { problemId, bestScore: 0, bestVerdict: 'FAIL', bestXp: 0, updatedAt: at, modes: [], locales: [] };
}

/** Star, follow-up and estimate XP of a v2 mission record (MISSOES-V2 §3.1); 0 elsewhere. */
export function questBonusXp(q: QuestRecord): number {
  if (!isV2MissionId(q.problemId)) return 0;
  const d = V2_MISSION_DIFFICULTY[q.problemId];
  const stars = Math.min(q.stars?.length ?? 0, STARS_PER_MISSION);
  const followUps = Math.min(q.followUps?.length ?? 0, FOLLOW_UPS_PER_MISSION);
  return stars * STAR_XP[d] + followUps * FOLLOW_UP_XP[d] + (q.estimateOk ? ESTIMATE_XP : 0);
}

export function totalXp(s: ProgressState): number {
  let total = 0;
  for (const q of Object.values(s.quests)) total += q.bestXp + questBonusXp(q);
  for (const i of Object.values(s.incidents)) total += i.xp;
  for (const r of Object.values(s.rogue ?? {})) total += r.bestXp;
  for (const id of Object.keys(s.achievements) as AchievementId[]) total += ACHIEVEMENT_XP[id] ?? 0;
  return total;
}

function v2Extras(a: Partial<QuestRecord>, b: Partial<QuestRecord>): Partial<QuestRecord> {
  const stars = union(a.stars ?? [], b.stars ?? []);
  const followUps = union(a.followUps ?? [], b.followUps ?? []);
  return {
    ...(stars.length ? { stars } : {}),
    ...(followUps.length ? { followUps } : {}),
    ...(a.estimateOk || b.estimateOk ? { estimateOk: true } : {}),
    ...(a.hintL3 || b.hintL3 ? { hintL3: true } : {}),
    ...(a.legacy || b.legacy ? { legacy: true as const } : {}),
  };
}

/** Both records from before AD-067 stay without `sealed`; otherwise either seal counts. */
function mergeSealed(a: QuestRecord, b: QuestRecord): Partial<QuestRecord> {
  if (a.sealed === undefined && b.sealed === undefined) return {};
  return { sealed: isQuestSealed(a) || isQuestSealed(b) };
}

function mergeQuest(a: QuestRecord, b: QuestRecord): QuestRecord {
  const firstPassAt = minIso(a.firstPassAt, b.firstPassAt);
  return {
    ...v2Extras(a, b),
    problemId: a.problemId,
    bestScore: Math.max(a.bestScore, b.bestScore),
    bestVerdict: bestVerdict(a.bestVerdict, b.bestVerdict),
    bestXp: Math.max(a.bestXp, b.bestXp),
    updatedAt: maxIso(a.updatedAt, b.updatedAt),
    modes: union(normalizeModes(a.modes), normalizeModes(b.modes)),
    locales: union(a.locales, b.locales),
    ...(firstPassAt ? { firstPassAt } : {}),
    ...mergeSealed(a, b),
  };
}

function mergeIncident(a: IncidentRecord, b: IncidentRecord): IncidentRecord {
  return { key: a.key, bestGrade: bestGrade(a.bestGrade, b.bestGrade), xp: Math.max(a.xp, b.xp), updatedAt: maxIso(a.updatedAt, b.updatedAt) };
}

const RUN_RESULTS = new Set<string>(['victory', 'cashout', 'broken']);
const RUN_RESULT_RANK: Record<RunResult, number> = { victory: 2, cashout: 1, broken: 0 };
const ROGUE_KEY = /^(daily:\d{4}-\d{2}-\d{2}|seed:\d{1,10}:[a-z0-9]{1,8})$/;

export function isRogueRunKey(key: unknown): key is string {
  return typeof key === 'string' && ROGUE_KEY.test(key);
}

function bestRunResult(a: RunResult, b: RunResult): RunResult {
  return RUN_RESULT_RANK[a] >= RUN_RESULT_RANK[b] ? a : b;
}

function rogueTotal(runs: Record<string, RogueRecord>): number {
  let total = 0;
  for (const r of Object.values(runs)) total += r.bestXp;
  return total;
}

function mergeRogue(a: RogueRecord, b: RogueRecord): RogueRecord {
  return { runKey: a.runKey, bestXp: Math.max(a.bestXp, b.bestXp), bestResult: bestRunResult(a.bestResult, b.bestResult), updatedAt: maxIso(a.updatedAt, b.updatedAt) };
}

/** Keeps the `PROGRESS_LIMITS.rogue` best runs (XP ↓, then runKey), so a long history never invalidates the state. */
function capRogue(runs: Record<string, RogueRecord>): Record<string, RogueRecord> {
  const keys = Object.keys(runs);
  if (keys.length <= PROGRESS_LIMITS.rogue) return runs;
  const kept = keys.sort((x, y) => runs[y]!.bestXp - runs[x]!.bestXp || (x < y ? -1 : x > y ? 1 : 0)).slice(0, PROGRESS_LIMITS.rogue);
  const out: Record<string, RogueRecord> = {};
  for (const key of kept.sort()) out[key] = runs[key]!;
  return out;
}

function mergeRecords<T>(a: Record<string, T>, b: Record<string, T>, fn: (x: T, y: T) => T): Record<string, T> {
  const out: Record<string, T> = {};
  for (const key of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    const x = a[key];
    const y = b[key];
    out[key] = x && y ? fn(x, y) : (x ?? y)!;
  }
  return out;
}

/** Max/union merge: commutative, associative and idempotent (AD-053). */
export function mergeProgress(a: ProgressState, b: ProgressState): ProgressState {
  const achievements: Partial<Record<AchievementId, string>> = {};
  for (const id of [...new Set([...Object.keys(a.achievements), ...Object.keys(b.achievements)])].sort() as AchievementId[]) {
    achievements[id] = minIso(a.achievements[id], b.achievements[id]);
  }
  const rogue = mergeRecords(a.rogue ?? {}, b.rogue ?? {}, mergeRogue);
  return {
    v: 2,
    quests: mergeRecords(a.quests, b.quests, mergeQuest),
    incidents: mergeRecords(a.incidents, b.incidents, mergeIncident),
    ...(Object.keys(rogue).length ? { rogue } : {}),
    achievements,
    counters: {
      comparisons: Math.max(a.counters.comparisons, b.counters.comparisons),
      survivedEvents: union(a.counters.survivedEvents, b.counters.survivedEvents),
    },
  };
}

export interface V1Completion {
  problemId?: string;
  verdict: Verdict;
  score: number;
  completedAt?: string;
}

/** The old `{ completions }` store becomes quest records with XP from the stored score/verdict. */
export function migrateV1(v1: { completions: Record<string, V1Completion> }): ProgressState {
  const state = emptyProgress();
  for (const [id, c] of Object.entries(v1.completions ?? {})) {
    const difficulty = getProblem(id)?.difficulty ?? legacyDifficulty(id);
    if (!difficulty || typeof c?.score !== 'number') continue;
    const problem = { difficulty, estimatedMinutes: { study: 0 } };
    const at = c.completedAt ?? '1970-01-01T00:00:00.000Z';
    const { xp } = questXp({ problem, verdict: c.verdict, score: c.score });
    state.quests[id] = {
      problemId: id,
      bestScore: c.score,
      bestVerdict: c.verdict,
      bestXp: xp,
      updatedAt: at,
      modes: [],
      locales: [],
      ...(c.verdict === 'PASS' ? { firstPassAt: at } : {}),
    };
  }
  const earliest = Object.values(state.quests).reduce<string | undefined>((m, q) => minIso(m, q.updatedAt), undefined);
  if (earliest) for (const id of earnedAchievements(state, [])) state.achievements[id] = earliest;
  return state;
}

/**
 * Missions v2 migration (MISSOES-V2 §6.2), run on every load: idempotent and lossless. Records of
 * archived missions stay as they are (so total XP never drops) and get `legacy: true`; achievements
 * are never revoked; ones that now hold (such as `veteran`) unlock at `at`.
 */
export function migrateMissionsV2(s: ProgressState, at: string): { state: ProgressState; unlocked: AchievementId[] } {
  let quests = s.quests;
  for (const [id, q] of Object.entries(s.quests)) {
    if (isArchivedProblemId(id) && !q.legacy) {
      if (quests === s.quests) quests = { ...s.quests };
      quests[id] = { ...q, legacy: true };
    }
  }
  const state = quests === s.quests ? s : { ...s, quests };
  const out = unlock(state, earnedAchievements(state, []), at);
  return { state: out.state, unlocked: out.unlocked };
}

export interface MissionTrackEntry {
  id: V2MissionId;
  tier: V2MissionTier;
  difficulty: Difficulty;
  /** Previous mission on the linear track; null for F1. */
  requires: V2MissionId | null;
  open: boolean;
  sealed: boolean;
  /** Open only thanks to pre-v2 seals (§6.2 items 4–5), not the track. */
  veteran: boolean;
}

const sealed = (state: ProgressState, id: string): boolean => isQuestSealed(state.quests[id]);

/** Linear track F1 → F2 → M1 → M2 → D1 with the veteran exceptions of §6.2. */
export function missionTrack(state: ProgressState): MissionTrackEntry[] {
  const legacySeals = Object.values(state.quests).filter((q) => isQuestSealed(q)).map((q) => legacyDifficulty(q.problemId));
  const veteranOpen: Record<V2MissionId, boolean> = {
    'url-shortener': false,
    'rate-limiter': legacySeals.includes('easy'),
    'chat-system': legacySeals.includes('medium'),
    'news-feed': legacySeals.includes('medium'),
    'delivery-app': sealed(state, 'uber-ride') || sealed(state, 'doordash-delivery'),
  };
  return V2_MISSION_IDS.map((id, i) => {
    const requires = i === 0 ? null : V2_MISSION_IDS[i - 1]!;
    const byTrack = requires === null || sealed(state, requires);
    return {
      id,
      tier: V2_MISSION_TIER[id],
      difficulty: V2_MISSION_DIFFICULTY[id],
      requires,
      open: byTrack || veteranOpen[id],
      sealed: sealed(state, id),
      veteran: !byTrack && veteranOpen[id],
    };
  });
}

/** First open, unsealed mission of the track; null once all five are sealed. */
export function nextMission(state: ProgressState): V2MissionId | null {
  return missionTrack(state).find((m) => m.open && !m.sealed)?.id ?? null;
}

/**
 * "Próxima missão" on the verdict screen: the first open, unsealed mission other than `currentId`.
 * Never a locked one; null when nothing else is open and unsealed.
 */
export function nextMissionAfter(state: ProgressState, currentId: string | null): V2MissionId | null {
  return missionTrack(state).find((m) => m.open && !m.sealed && m.id !== currentId)?.id ?? null;
}

export const PROGRESS_LIMITS = { quests: 200, incidents: 500, rogue: 200 } as const;

const VERDICTS = new Set(['PASS', 'PARTIAL', 'FAIL']);
const GRADES = new Set(['S', 'A', 'B', 'C', 'D']);

const LOCALES = new Set(['en', 'pt-BR']);
const ISO = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;

function str(v: unknown, max = 120): v is string {
  return typeof v === 'string' && v.length > 0 && v.length <= max;
}
function n(v: unknown, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
}

/**
 * Shape check for a client-sent state. Unknown fields (such as a bogus `xp`) are dropped:
 * totals are always recomputed. Returns null when the shape or sizes are wrong. Records of
 * archived missions are kept and marked `legacy`; v2 bonuses on them are dropped, and `legacy`
 * on any other id is ignored.
 */
export function sanitizeProgress(raw: unknown): ProgressState | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 2) return null;
  const quests = r.quests && typeof r.quests === 'object' ? (r.quests as Record<string, unknown>) : null;
  const incidents = r.incidents && typeof r.incidents === 'object' ? (r.incidents as Record<string, unknown>) : null;
  const achievementsIn = r.achievements && typeof r.achievements === 'object' ? (r.achievements as Record<string, unknown>) : null;
  const counters = r.counters && typeof r.counters === 'object' ? (r.counters as Record<string, unknown>) : null;
  if (!quests || !incidents || !achievementsIn || !counters) return null;
  if (Object.keys(quests).length > PROGRESS_LIMITS.quests || Object.keys(incidents).length > PROGRESS_LIMITS.incidents) return null;
  const out = emptyProgress();
  for (const [id, q] of Object.entries(quests)) {
    const x = q as Record<string, unknown>;
    if (!str(id) || !x || x.problemId !== id || !n(x.bestScore, 100) || !VERDICTS.has(x.bestVerdict as string)) return null;
    if (!n(x.bestXp, 10_000) || !str(x.updatedAt, 40) || !ISO.test(x.updatedAt)) return null;
    if (!Array.isArray(x.modes) || !x.modes.every((m) => parseGameMode(m) !== null) || x.modes.length > 3) return null;
    if (!Array.isArray(x.locales) || !x.locales.every((l) => LOCALES.has(l as string)) || x.locales.length > 2) return null;
    if (x.firstPassAt !== undefined && !(str(x.firstPassAt, 40) && ISO.test(x.firstPassAt))) return null;
    const ids = (v: unknown, max: number) => v === undefined || (Array.isArray(v) && v.length <= max && v.every((e) => str(e, 60)));
    if (!ids(x.stars, STARS_PER_MISSION) || !ids(x.followUps, FOLLOW_UPS_PER_MISSION)) return null;
    if (x.sealed !== undefined && typeof x.sealed !== 'boolean') return null;
    for (const flag of ['estimateOk', 'hintL3', 'legacy'] as const) if (x[flag] !== undefined && typeof x[flag] !== 'boolean') return null;
    const archived = isArchivedProblemId(id);
    out.quests[id] = {
      ...v2Extras(
        archived
          ? { hintL3: x.hintL3 === true, legacy: true }
          : { stars: x.stars as string[] | undefined, followUps: x.followUps as string[] | undefined, estimateOk: x.estimateOk === true, hintL3: x.hintL3 === true },
        {},
      ),
      problemId: id,
      bestScore: x.bestScore,
      bestVerdict: x.bestVerdict as Verdict,
      bestXp: Math.round(x.bestXp),
      updatedAt: x.updatedAt,
      modes: normalizeModes(x.modes),
      locales: union([], x.locales as Locale[]),
      ...(x.firstPassAt ? { firstPassAt: x.firstPassAt as string } : {}),
      ...(typeof x.sealed === 'boolean' ? { sealed: x.sealed } : {}),
    };
  }
  for (const [key, i] of Object.entries(incidents)) {
    const x = i as Record<string, unknown>;
    if (!str(key, 200) || !x || x.key !== key || !GRADES.has(x.bestGrade as string) || !n(x.xp, 1_000) || !str(x.updatedAt, 40)) return null;
    out.incidents[key] = { key, bestGrade: x.bestGrade as IncidentGrade, xp: Math.round(x.xp), updatedAt: x.updatedAt };
  }
  if (r.rogue !== undefined) {
    if (!r.rogue || typeof r.rogue !== 'object' || Array.isArray(r.rogue)) return null;
    const runs: Record<string, RogueRecord> = {};
    for (const [key, v] of Object.entries(r.rogue as Record<string, unknown>)) {
      const x = v as Record<string, unknown>;
      if (!isRogueRunKey(key) || !x || x.runKey !== key || !n(x.bestXp, ROGUE_XP_CAP) || !RUN_RESULTS.has(x.bestResult as string)) return null;
      if (!str(x.updatedAt, 40) || !ISO.test(x.updatedAt)) return null;
      runs[key] = { runKey: key, bestXp: Math.round(x.bestXp), bestResult: x.bestResult as RunResult, updatedAt: x.updatedAt };
    }
    const capped = capRogue(runs);
    if (Object.keys(capped).length) out.rogue = capped;
  }
  for (const [id, at] of Object.entries(achievementsIn)) {
    if (!(id in ACHIEVEMENT_XP) || !str(at, 40)) return null;
    out.achievements[id as AchievementId] = at;
  }
  const events = counters.survivedEvents;
  if (!n(counters.comparisons, 1_000_000) || !Array.isArray(events) || events.length > 100 || !events.every((e) => str(e, 60))) return null;
  out.counters = { comparisons: Math.round(counters.comparisons), survivedEvents: union([], events as ChaosEventId[]) };
  return out;
}

