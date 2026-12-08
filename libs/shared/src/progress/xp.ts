import type { Difficulty, Problem } from '../schema/problem';
import { INTERVIEW_TIME_LIMIT_MS, type Verdict } from '../schema/judge';
import { goalShare, type GoalTally } from './seal';

export type IncidentGrade = 'S' | 'A' | 'B' | 'C' | 'D';

export const BASE_XP: Record<Difficulty, number> = { easy: 100, medium: 200, hard: 350 };
export const INCIDENT_GRADE_XP: Record<IncidentGrade, number> = { S: 120, A: 90, B: 60, C: 30, D: 10 };
export const POSTMORTEM_GRADE_XP: Record<IncidentGrade, number> = { S: 50, A: 40, B: 25, C: 10, D: 0 };
/** Per-star, per-question and estimate bonuses of a v2 mission (MISSOES-V2 §3.1). */
export const STAR_XP: Record<Difficulty, number> = { easy: 15, medium: 30, hard: 52 };
export const FOLLOW_UP_XP: Record<Difficulty, number> = { easy: 10, medium: 20, hard: 35 };
export const ESTIMATE_XP = 5;
/** A daily diagnosis fixed, once per UTC day. Small on purpose: it is a warm-up, not a mission. */
export const DIAGNOSIS_XP = 10;
/** Three design bonuses from the mission sheet plus the planning star (AD-114). */
export const STARS_PER_MISSION = 4;
/** The planning star: napkin sums all right and the requirements contract kept (AD-114). */
export const PLAN_STAR_ID = 'plan';
export const PLAN_STAR_MIN_CONTRACT = 80;

/** Planning is optional: the star comes from sums that landed plus a contract the drawing keeps. */
export function earnsPlanStar(estimateOk: boolean, contractScore: number | null | undefined): boolean {
  return estimateOk && contractScore != null && contractScore >= PLAN_STAR_MIN_CONTRACT;
}
export const FOLLOW_UPS_PER_MISSION = 3;
const GRADE_RANK: Record<IncidentGrade, number> = { S: 4, A: 3, B: 2, C: 1, D: 0 };
const VERDICT_RANK: Record<Verdict, number> = { PASS: 2, PARTIAL: 1, FAIL: 0 };

export function gradeAtLeast(grade: IncidentGrade, min: IncidentGrade): boolean {
  return GRADE_RANK[grade] >= GRADE_RANK[min];
}

export function bestGrade(a: IncidentGrade, b: IncidentGrade): IncidentGrade {
  return GRADE_RANK[a] >= GRADE_RANK[b] ? a : b;
}

export function bestVerdict(a: Verdict, b: Verdict): Verdict {
  return VERDICT_RANK[a] >= VERDICT_RANK[b] ? a : b;
}

export type XpLineKey =
  | 'quest'
  | 'goals'
  | 'interview'
  | 'budget'
  | 'alreadyEarned'
  | 'incident'
  | 'postmortem'
  | 'achievement'
  | 'star'
  | 'followUp'
  | 'estimate'
  | 'rogue'
  | 'diagnosis';

export interface XpLine {
  key: XpLineKey;
  amount: number;
  /** Achievement id or other detail for the label. */
  detail?: string;
}

export interface QuestXpInput {
  problem: Pick<Problem, 'difficulty'>;
  verdict: Verdict;
  score: number;
  /** Interview mode only: elapsed time of the attempt. */
  interviewElapsedMs?: number | null;
  /** cost / cap at the reference workload, when the quest has a cap. */
  budgetRatio?: number | null;
  /** Objective and goals met on the submission (v2 missions); absent = a quest without goals. */
  goals?: GoalTally | null;
}

/**
 * XP a judged attempt is worth before the no-farming rule (FEATURES F3). With goals (AD-067) half of
 * verdict × score is fixed and the other half scales with the objective plus goals met.
 */
export function questXp(input: QuestXpInput): { xp: number; lines: XpLine[] } {
  const base = BASE_XP[input.problem.difficulty];
  const score = Math.max(0, Math.min(100, input.score));
  const q = input.verdict === 'PASS' ? score / 100 : input.verdict === 'PARTIAL' ? (0.6 * score) / 100 : 0;
  if (q === 0) return { xp: 0, lines: [] };
  const lines: XpLine[] = [];
  if (input.goals) {
    lines.push({ key: 'quest', amount: Math.round(base * q * 0.5), detail: 'half' });
    const met = Math.min(input.goals.met, input.goals.total) + (input.goals.objective ? 1 : 0);
    const goalXp = Math.round(base * q * 0.5 * goalShare(input.goals));
    if (goalXp > 0) lines.push({ key: 'goals', amount: goalXp, detail: `${met}/${input.goals.total + 1}` });
  } else {
    lines.push({ key: 'quest', amount: Math.round(base * q) });
  }
  if (input.interviewElapsedMs != null && input.interviewElapsedMs <= INTERVIEW_TIME_LIMIT_MS) {
    lines.push({ key: 'interview', amount: Math.round(base * 0.25) });
  }
  if (input.budgetRatio != null && input.budgetRatio <= 0.85) lines.push({ key: 'budget', amount: Math.round(base * 0.1) });
  return { xp: lines.reduce((s, l) => s + l.amount, 0), lines };
}

/** "+N XP" on a quest card: a perfect first PASS, without interview or budget bonuses. */
export function questXpPreview(problem: Pick<Problem, 'difficulty'>): number {
  return BASE_XP[problem.difficulty];
}

export const ROGUE_XP_CAP = 300;

/** Ultimato run (RG-10.2): min(300, 20 × clean + 10 × wounded + 100 on victory). */
export function rogueXp(cleanRounds: number, woundedRounds: number, victory: boolean): number {
  const clean = Math.max(0, Math.floor(cleanRounds));
  const wounded = Math.max(0, Math.floor(woundedRounds));
  return Math.min(ROGUE_XP_CAP, 20 * clean + 10 * wounded + (victory ? 100 : 0));
}

export function incidentXp(grade: IncidentGrade, postmortemGrade?: IncidentGrade | null): number {
  return INCIDENT_GRADE_XP[grade] + (postmortemGrade ? POSTMORTEM_GRADE_XP[postmortemGrade] : 0);
}

/** Cumulative XP to reach each level: Fibonacci × 100 (L2 = 100, L3 = 200, L4 = 300, L5 = 500 …). */
export function levelThreshold(level: number): number {
  if (level <= 1) return 0;
  let a = 1;
  let b = 2;
  if (level === 2) return 100;
  if (level === 3) return 200;
  for (let l = 4; l <= level; l++) {
    const next = a + b;
    a = b;
    b = next;
  }
  return b * 100;
}

export type TitleKey = 'apprentice' | 'artisan' | 'architect' | 'masterArchitect' | 'archmage' | 'legend';

export function titleOf(level: number): TitleKey {
  if (level <= 2) return 'apprentice';
  if (level <= 4) return 'artisan';
  if (level <= 6) return 'architect';
  if (level <= 8) return 'masterArchitect';
  if (level <= 10) return 'archmage';
  return 'legend';
}

export function levelOf(xp: number): { level: number; title: TitleKey; floor: number; next: number } {
  let level = 1;
  while (xp >= levelThreshold(level + 1)) level += 1;
  return { level, title: titleOf(level), floor: levelThreshold(level), next: levelThreshold(level + 1) };
}
