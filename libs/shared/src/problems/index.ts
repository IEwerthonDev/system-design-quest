import type { Difficulty, Problem, ProblemDefinition } from '../schema/problem';
import { attachBilingualCopy } from '../i18n/localize-problem';
import { MISSION_PROBLEM_COPY_EN, MISSIONS } from '../missions/fichas';
import { isArchivedProblemId } from './archive';
import { PROBLEM_COPY_EN } from './copy-en';
import { EASY_PROBLEMS } from './easy';
import { HARD_PROBLEMS } from './hard';
import { MEDIUM_PROBLEMS } from './medium';
import { SANDBOX_PROBLEM } from './sandbox';
import { URL_SHORTENER_ID } from './url-shortener';
import { SANDBOX_PROBLEM_ID } from '../schema/normalize-graph';

export type ProblemFilter = {
  difficulty?: Difficulty | 'all';
  tag?: string;
};

function withArchivedCopy(definition: ProblemDefinition): Problem {
  const en = PROBLEM_COPY_EN[definition.id];
  if (!en) {
    throw new Error(`Missing English problem copy for id: ${definition.id}`);
  }
  return attachBilingualCopy(definition, en);
}

/** The five v2 missions (MISSOES-V2): the only playable catalogue. */
const CATALOG: readonly Problem[] = MISSIONS.map((mission) =>
  attachBilingualCopy(mission.problem, MISSION_PROBLEM_COPY_EN[mission.id]),
).sort((a, b) => (a.orderInTrack ?? 0) - (b.orderInTrack ?? 0));

/** The 23 pre-v2 missions, kept for reading and replay (Archive). Never listed with the catalogue. */
const ARCHIVE: readonly Problem[] = [...EASY_PROBLEMS, ...MEDIUM_PROBLEMS, ...HARD_PROBLEMS]
  .filter((definition) => isArchivedProblemId(definition.id))
  .map(withArchivedCopy);

const PROBLEMS_BY_ID: Record<string, Problem> = Object.fromEntries(
  [...ARCHIVE, ...CATALOG].map((problem) => [problem.id, problem]),
);

export const URL_SHORTENER: Problem = PROBLEMS_BY_ID[URL_SHORTENER_ID]!;

/** Any problem by id: a v2 mission, an archived one (read-only) or the free lab. */
export function getProblem(id: string): Problem | undefined {
  if (id === SANDBOX_PROBLEM_ID) {
    return SANDBOX_PROBLEM;
  }
  return PROBLEMS_BY_ID[id];
}

/** The playable catalogue in track order: the five v2 missions. */
export function listProblems(): Problem[] {
  return [...CATALOG];
}

/** The archived pre-v2 missions, for the Archive tab and replays. */
export function listArchivedProblems(): Problem[] {
  return [...ARCHIVE];
}

export function listProblemsByDifficulty(difficulty: Difficulty): Problem[] {
  return listProblems().filter((problem) => problem.difficulty === difficulty);
}

export function filterProblems(filter: ProblemFilter = {}): Problem[] {
  let results = listProblems();

  if (filter.difficulty && filter.difficulty !== 'all') {
    results = results.filter((problem) => problem.difficulty === filter.difficulty);
  }

  if (filter.tag) {
    const tag = filter.tag.toLowerCase();
    results = results.filter((problem) =>
      problem.tags.some((entry) => entry.toLowerCase() === tag),
    );
  }

  return results;
}

export function getRecommendedProblems(): Problem[] {
  return listProblems().filter((problem) => problem.isRecommended);
}

export function countByDifficulty(): Record<Difficulty, number> {
  const counts: Record<Difficulty, number> = { easy: 0, medium: 0, hard: 0 };
  for (const problem of CATALOG) {
    counts[problem.difficulty] += 1;
  }
  return counts;
}

export { URL_SHORTENER_ID } from './url-shortener';
export { SANDBOX_PROBLEM } from './sandbox';
export { SANDBOX_PROBLEM_ID } from '../schema/normalize-graph';
