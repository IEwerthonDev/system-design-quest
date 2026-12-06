import { isProofPredicate, type Locale, type Mission, type MissionEvaluation } from '@sdq/shared';
import { tReplace } from '../i18n/t';

export interface CurrentGoal {
  index: number;
  total: number;
  title: string;
  /**
   * Live value of a proof goal (p99, a disaster, a node's load); null for goals about the drawing's shape and
   * for the capacity goal, whose ceiling and bottleneck the status line already shows from the same source.
   */
  live: string | null;
}

/** The first open goal of a v2 mission, or null when every goal holds. */
export function currentGoal(mission: Mission, evaluation: MissionEvaluation, locale: Locale): CurrentGoal | null {
  const index = mission.steps.findIndex((s) => s.id === evaluation.currentStepId);
  if (index < 0) return null;
  const step = mission.steps[index]!;
  const live = evaluation.steps.find((s) => s.id === step.id)?.live ?? null;
  const echoesStatus = step.live.text[locale].includes('{maxRps}');
  return {
    index: index + 1,
    total: mission.steps.length,
    title: step.title[locale],
    live: isProofPredicate(step.check) && !echoesStatus ? live : null,
  };
}

/** Text the HUD status line appends in a v2 mission (MISSOES-V2 §5.4). */
export function goalStatusText(mission: Mission, evaluation: MissionEvaluation, locale: Locale): string {
  const goal = currentGoal(mission, evaluation, locale);
  if (!goal) return tReplace('goals.status.allDone', { m: mission.steps.length });
  const head = tReplace('goals.status.current', { n: goal.index, m: goal.total, title: goal.title });
  return goal.live ? `${head}: ${goal.live}` : head;
}

/** Titles of the goals still open, in order (submit warning, MISSOES-V2 §2.5). */
export function openGoalTitles(mission: Mission, evaluation: MissionEvaluation, locale: Locale): string[] {
  const done = new Set(evaluation.steps.filter((s) => s.done).map((s) => s.id));
  return mission.steps.filter((s) => !done.has(s.id)).map((s) => s.title[locale]);
}
