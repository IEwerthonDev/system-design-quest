import type { ArchitectureFinding, ArchitectureGraph, FindingCode } from './architecture-graph';
import type { Locale } from './problem';

export type MentorAction = 'evaluate' | 'hint' | 'bottlenecks' | 'improve' | 'missing';

export const MENTOR_ACTIONS: readonly MentorAction[] = [
  'evaluate',
  'hint',
  'bottlenecks',
  'improve',
  'missing',
] as const;

export interface MentorInput {
  action: MentorAction;
  graph: ArchitectureGraph;
  findings?: ArchitectureFinding[];
  locale?: Locale;
  /** Free-form question from the player (own-model mentor). */
  question?: string;
  /** Problem statement the player is solving, when there is one. */
  problemBrief?: string;
  /** Cost cap of the quest at its reference load (AD-051), so hints can weigh cost. */
  budget?: MentorBudget;
}

export interface MentorBudget {
  capUsd: number;
  costUsd: number;
  status: 'under' | 'near' | 'over';
  enforcement: 'hard' | 'soft';
  workloadRps: number;
}

export interface MentorResult {
  action: MentorAction;
  title: string;
  body: string;
  relatedFindings?: FindingCode[];
}
