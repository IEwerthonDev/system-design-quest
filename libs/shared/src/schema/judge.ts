import type { ContractReport } from '../contract/requirement-contract';
import type { ArchitectureGraph } from './architecture-graph';
import type { Locale } from './problem';

export type Verdict = 'PASS' | 'PARTIAL' | 'FAIL';

export type GameMode = 'study' | 'interview' | 'sandbox';

/** Interview mode (AD-066): one clock for every mission, like a real system design round. */
export const INTERVIEW_TIME_LIMIT_MS = 45 * 60_000;

/** Reads a mode from storage or the network; anything unknown is null. */
export function parseGameMode(value: unknown): GameMode | null {
  return value === 'study' || value === 'interview' || value === 'sandbox' ? value : null;
}

export interface JudgeInput {
  problemId: string;
  requirements: {
    functional: string[];
    nonFunctional: string[];
  };
  graph: ArchitectureGraph;
  mode: GameMode;
  /** Narrative language for prompts + mock; defaults to pt-BR when omitted */
  locale?: Locale;
}

export interface FeedbackItem {
  title: string;
  explanation: string;
  howToImprove: string;
  whyItMatters: string;
  severity?: 'blocker' | 'major' | 'minor';
  relatedComponents?: string[];
  /** AI items (AD-132) and engine items with a place on the drawing (AD-135): ids of the components or connections the item is about. */
  nodeIds?: string[];
  /** AI items (AD-132): the number or engine finding the item rests on. */
  evidence?: string;
  /** Engine items: stable key of the finding (rule, path finding, goal), the same in every locale (AD-135). */
  code?: string;
}

export interface ReqCoverageItem {
  requirement: string;
  type: 'functional' | 'nonFunctional';
  status: 'covered' | 'partial' | 'missing';
  explanation: string;
}

export interface JudgeDebate {
  rigorous: string;
  pragmatic: string;
  consensus: string;
}

export interface JudgeResult {
  verdict: Verdict;
  score: number;
  summary: string;
  nextStep: string;
  strengths: FeedbackItem[];
  criticalIssues: FeedbackItem[];
  improvements: FeedbackItem[];
  requirementCoverage: ReqCoverageItem[];
  judgeDebate: JudgeDebate;
  /** Required for PASS on LLM path; structural-only fills from checklist */
  scaleNarrative: string;
  /** Optional machine-readable structural codes for tests/debug */
  structuralCodes?: string[];
  /** Cost cap at the quest's reference workload (AD-051); absent on quests without a cap */
  budget?: JudgeBudget;
  /** Requirements contract (F1): what the player promised × what the drawing delivers; absent in the free lab. */
  contract?: ContractReport;
  /**
   * Version of the judge's criterion that produced this result (AD-129). Absent = v1: results saved before
   * v2 keep their score and are never re-judged.
   */
  judgeVersion?: number;
}

export interface JudgeBudget {
  costUsd: number;
  capUsd: number;
  status: 'under' | 'near' | 'over';
  penalty: number;
  enforcement?: 'hard' | 'soft';
  capacityOk?: boolean | null;
}

/** Response from one judge role before consensus merge. */
export interface JudgePartialResult {
  score: number;
  strengths: FeedbackItem[];
  criticalIssues: FeedbackItem[];
  improvements: FeedbackItem[];
  requirementCoverage: ReqCoverageItem[];
  rationale: string;
}
