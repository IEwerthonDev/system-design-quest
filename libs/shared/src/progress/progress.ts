import type { ArchitectureFinding } from '../schema/architecture-graph';
import type { GameMode, JudgeResult, Verdict } from '../schema/judge';
import type { Difficulty, Locale, Problem } from '../schema/problem';
import type { ChaosEventId } from '../resilience/failure-catalog';
import { listProblems, getProblem } from '../problems/index';
import {
  bestGrade,
  bestVerdict,
  gradeAtLeast,
  incidentXp,
  INCIDENT_GRADE_XP,
  POSTMORTEM_GRADE_XP,
  questXp,
  type IncidentGrade,
  type XpLine,
} from './xp';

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
  | 'polyglot';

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
};

export const ACHIEVEMENT_IDS = Object.keys(ACHIEVEMENT_XP) as AchievementId[];

export interface QuestRecord {
  problemId: string;
  bestScore: number;
  bestVerdict: Verdict;
  bestXp: number;
  firstPassAt?: string;
  updatedAt: string;
  modes: GameMode[];
  locales: Locale[];
}

export interface IncidentRecord {
  key: string;
  bestGrade: IncidentGrade;
  xp: number;
  updatedAt: string;
}

export interface ProgressState {
  v: 2;
  quests: Record<string, QuestRecord>;
  incidents: Record<string, IncidentRecord>;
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
      at: string;
    }
  | { kind: 'compared'; at: string }
  | { kind: 'incident'; key: string; grade: IncidentGrade; postmortemGrade?: IncidentGrade; at: string }
  | { kind: 'resilience'; eventId: ChaosEventId; verdict: string; at: string };

export interface ProgressOutcome {
  state: ProgressState;
  xpGained: number;
  breakdown: XpLine[];
  unlocked: AchievementId[];
}

export function emptyProgress(): ProgressState {
  return { v: 2, quests: {}, incidents: {}, achievements: {}, counters: { comparisons: 0, survivedEvents: [] } };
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
    .filter((p) => p.difficulty === difficulty)
    .map((p) => p.id);
  return ids.length > 0 && ids.every((id) => state.quests[id]?.bestVerdict === 'PASS');
}

/** Achievements whose condition holds now; `trigger` adds the event-only ones. */
function earnedAchievements(state: ProgressState, trigger: AchievementId[]): AchievementId[] {
  const out = new Set<AchievementId>(trigger);
  if (Object.values(state.quests).some((q) => q.bestVerdict === 'PASS')) out.add('first_seal');
  if (actComplete(state, 'easy')) out.add('act_1');
  if (actComplete(state, 'medium')) out.add('act_2');
  if (actComplete(state, 'hard')) out.add('act_3');
  if (Object.values(state.quests).some((q) => q.bestVerdict === 'PASS' && q.bestScore >= 95)) out.add('flawless');
  if (Object.values(state.quests).some((q) => q.locales.includes('en') && q.locales.includes('pt-BR'))) out.add('polyglot');
  if (state.counters.comparisons > 0) out.add('cartographer');
  if (state.counters.survivedEvents.length >= 5) out.add('chaos_tamer');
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

  if (e.kind === 'judged') {
    const budgetRatio = e.result.budget && e.result.budget.capUsd > 0 ? e.result.budget.costUsd / e.result.budget.capUsd : null;
    const speedrunElapsedMs = e.mode === 'speedrun' && e.elapsedMs != null ? e.elapsedMs : null;
    const { xp, lines } = questXp({ problem: e.problem, verdict: e.result.verdict, score: e.result.score, speedrunElapsedMs, budgetRatio });
    const prev = state.quests[e.problem.id];
    const prevBest = prev?.bestXp ?? 0;
    const pass = e.result.verdict === 'PASS';
    const record: QuestRecord = {
      problemId: e.problem.id,
      bestScore: Math.max(prev?.bestScore ?? 0, e.result.score),
      bestVerdict: prev ? bestVerdict(prev.bestVerdict, e.result.verdict) : e.result.verdict,
      bestXp: Math.max(prevBest, xp),
      updatedAt: prev ? maxIso(prev.updatedAt, e.at) : e.at,
      modes: union(prev?.modes ?? [], [e.mode]),
      locales: union(prev?.locales ?? [], [e.locale]),
      ...(pass || prev?.firstPassAt ? { firstPassAt: minIso(prev?.firstPassAt, pass ? e.at : undefined) } : {}),
    };
    state = { ...state, quests: { ...state.quests, [e.problem.id]: record } };
    questGain = Math.max(0, xp - prevBest);
    if (xp > 0) {
      breakdown.push(...lines);
      if (prevBest > 0) breakdown.push({ key: 'alreadyEarned', amount: -Math.min(prevBest, xp) });
    }
    if (pass && !e.findings.some((f) => f.code === 'SPOF')) trigger.push('no_spof');
    if (pass && budgetRatio != null && budgetRatio <= 0.85) trigger.push('light_purse');
    if (pass && speedrunElapsedMs != null && speedrunElapsedMs <= e.problem.estimatedMinutes.speedrun * 60_000 * 0.5) trigger.push('swift');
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
  }

  const unlocked = unlock(state, earnedAchievements(state, trigger), e.at);
  breakdown.push(...unlocked.lines);
  const achievementGain = unlocked.lines.reduce((sum, l) => sum + l.amount, 0);
  return { state: unlocked.state, xpGained: questGain + achievementGain, breakdown, unlocked: unlocked.unlocked };
}

export function totalXp(s: ProgressState): number {
  let total = 0;
  for (const q of Object.values(s.quests)) total += q.bestXp;
  for (const i of Object.values(s.incidents)) total += i.xp;
  for (const id of Object.keys(s.achievements) as AchievementId[]) total += ACHIEVEMENT_XP[id] ?? 0;
  return total;
}

function mergeQuest(a: QuestRecord, b: QuestRecord): QuestRecord {
  const firstPassAt = minIso(a.firstPassAt, b.firstPassAt);
  return {
    problemId: a.problemId,
    bestScore: Math.max(a.bestScore, b.bestScore),
    bestVerdict: bestVerdict(a.bestVerdict, b.bestVerdict),
    bestXp: Math.max(a.bestXp, b.bestXp),
    updatedAt: maxIso(a.updatedAt, b.updatedAt),
    modes: union(a.modes, b.modes),
    locales: union(a.locales, b.locales),
    ...(firstPassAt ? { firstPassAt } : {}),
  };
}

function mergeIncident(a: IncidentRecord, b: IncidentRecord): IncidentRecord {
  return { key: a.key, bestGrade: bestGrade(a.bestGrade, b.bestGrade), xp: Math.max(a.xp, b.xp), updatedAt: maxIso(a.updatedAt, b.updatedAt) };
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
  return {
    v: 2,
    quests: mergeRecords(a.quests, b.quests, mergeQuest),
    incidents: mergeRecords(a.incidents, b.incidents, mergeIncident),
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
    const problem = getProblem(id);
    if (!problem || typeof c?.score !== 'number') continue;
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

export const PROGRESS_LIMITS = { quests: 200, incidents: 500 } as const;

const VERDICTS = new Set(['PASS', 'PARTIAL', 'FAIL']);
const GRADES = new Set(['S', 'A', 'B', 'C', 'D']);
const MODES = new Set(['study', 'speedrun', 'sandbox']);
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
 * totals are always recomputed. Returns null when the shape or sizes are wrong.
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
    if (!Array.isArray(x.modes) || !x.modes.every((m) => MODES.has(m as string)) || x.modes.length > 3) return null;
    if (!Array.isArray(x.locales) || !x.locales.every((l) => LOCALES.has(l as string)) || x.locales.length > 2) return null;
    if (x.firstPassAt !== undefined && !(str(x.firstPassAt, 40) && ISO.test(x.firstPassAt))) return null;
    out.quests[id] = {
      problemId: id,
      bestScore: x.bestScore,
      bestVerdict: x.bestVerdict as Verdict,
      bestXp: Math.round(x.bestXp),
      updatedAt: x.updatedAt,
      modes: union([], x.modes as GameMode[]),
      locales: union([], x.locales as Locale[]),
      ...(x.firstPassAt ? { firstPassAt: x.firstPassAt as string } : {}),
    };
  }
  for (const [key, i] of Object.entries(incidents)) {
    const x = i as Record<string, unknown>;
    if (!str(key, 200) || !x || x.key !== key || !GRADES.has(x.bestGrade as string) || !n(x.xp, 1_000) || !str(x.updatedAt, 40)) return null;
    out.incidents[key] = { key, bestGrade: x.bestGrade as IncidentGrade, xp: Math.round(x.xp), updatedAt: x.updatedAt };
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

