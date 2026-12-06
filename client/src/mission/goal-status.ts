import { isProofPredicate, type Locale, type Mission, type MissionEvaluation } from '@sdq/shared';
import { tReplace } from '../i18n/t';

export interface CurrentGoal {
  index: number;
  total: number;
  title: string;
  /** Live value of a proof goal (capacity, p99, a disaster); null for goals about the drawing's shape. */
  live: string | null;
}

/** The first open goal of a v2 mission, or null when every goal holds. */
export function currentGoal(mission: Mission, evaluation: MissionEvaluation, locale: Locale): CurrentGoal | null {
  const index = mission.steps.findIndex((s) => s.id === evaluation.currentStepId);
  if (index < 0) return null;
  const step = mission.steps[index]!;
  const live = evaluation.steps.find((s) => s.id === step.id)?.live ?? null;
  return { index: index + 1, total: mission.steps.length, title: step.title[locale], live: isProofPredicate(step.check) ? live : null };
}

/** Text the HUD status line appends in a v2 mission (MISSOES-V2 §5.4). */
export function goalStatusText(mission: Mission, evaluation: MissionEvaluation, locale: Locale): string {
  const goal = currentGoal(mission, evaluation, locale);
  if (!goal) return tReplace('goals.status.allDone', { m: mission.steps.length });
  const head = tReplace('goals.status.current', { n: goal.index, m: goal.total, title: goal.title });
  return goal.live ? `${head}: ${goal.live}` : head;
}
