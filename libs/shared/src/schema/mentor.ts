import type { ArchitectureFinding, ArchitectureGraph, FindingCode } from './architecture-graph';
import type { Locale } from './problem';
import type { PostmortemDraft } from '../incident/postmortem-rubric';
import type { IncidentSummary } from '../incident/incident';

export type MentorAction = 'evaluate' | 'hint' | 'bottlenecks' | 'improve' | 'missing' | 'postmortem';

export const MENTOR_ACTIONS: readonly MentorAction[] = [
  'evaluate',
  'hint',
  'bottlenecks',
  'improve',
  'missing',
] as const;

/** Every action the mentor route accepts; `postmortem` is reviewed from the incident screen only. */
export const MENTOR_REQUEST_ACTIONS: readonly MentorAction[] = [...MENTOR_ACTIONS, 'postmortem'];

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
  /** action 'postmortem': the player's postmortem and the drill it describes (AD-054). */
  postmortem?: PostmortemDraft;
  incident?: IncidentSummary;
  /** The player's requirements contract as the canvas measures it (F1, C6). */
  requirements?: MentorRequirement[];
  /** The mission goals as the engine measures them (C6). */
  goals?: MentorGoal[];
  /** Classic pitfalls of the mission this drawing falls into (deterministic, from the ficha). */
  pitfalls?: string[];
}

export interface MentorRequirement {
  text: string;
  status: 'covered' | 'partial' | 'missing' | 'out_of_scope';
}

export interface MentorGoal {
  title: string;
  done: boolean;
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
