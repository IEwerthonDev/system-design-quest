import {
  applyProgressEvent,
  emptyProgress,
  mergeProgress,
  migrateMissionsV2,
  migrateV1,
  sanitizeProgress,
  type Difficulty,
  type ProgressEvent,
  type ProgressOutcome,
  type ProgressState,
  type Verdict,
} from '@sdq/shared';

import { PROGRESS_STORAGE_KEY } from './keys';
export { PROGRESS_STORAGE_KEY };

export interface ProblemCompletion {
  problemId: string;
  verdict: Verdict;
  score: number;
  completedAt: string;
}

export interface ProgressStore {
  completions: Record<string, ProblemCompletion>;
}

export const EMPTY_PROGRESS: ProgressStore = {
  completions: {},
};

function resolveStorage(storage?: Storage): Storage {
  if (storage) {
    return storage;
  }
  if (typeof localStorage === 'undefined') {
    throw new Error('localStorage is not available');
  }
  return localStorage;
}

export function loadProgress(storage?: Storage): ProgressStore {
  const target = resolveStorage(storage);
  const raw = target.getItem(PROGRESS_STORAGE_KEY);
  if (!raw) {
    return { completions: {} };
  }

  try {
    const parsed = JSON.parse(raw) as Partial<ProgressStore>;
    return {
      completions: parsed.completions ?? {},
    };
  } catch {
    return { completions: {} };
  }
}

function readRaw(target: Storage): Record<string, unknown> {
  try {
    const parsed = JSON.parse(target.getItem(PROGRESS_STORAGE_KEY) ?? '{}') as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Writes completions and keeps the v2 progression fields stored next to them (AD-053). */
export function saveProgress(store: ProgressStore, storage?: Storage): ProgressStore {
  const target = resolveStorage(storage);
  target.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({ ...readRaw(target), completions: store.completions }));
  return store;
}

/**
 * Progression state v2 from `sdq-progress`. A store that only has v1 `completions` is migrated;
 * completions recorded after a v2 save are merged in, so nothing earned is lost.
 */
export function loadProgressState(storage?: Storage, now: () => string = () => new Date().toISOString()): ProgressState {
  const target = resolveStorage(storage);
  const raw = readRaw(target);
  const completions = (raw.completions && typeof raw.completions === 'object' ? raw.completions : {}) as ProgressStore['completions'];
  const fromV1 = migrateV1({ completions });
  const v2 = raw.v === 2 ? sanitizeProgress(raw) : null;
  return migrateMissionsV2(v2 ? mergeProgress(v2, fromV1) : fromV1, now()).state;
}

export function saveProgressState(state: ProgressState, storage?: Storage): ProgressState {
  const target = resolveStorage(storage);
  const raw = readRaw(target);
  const completions = { ...((raw.completions as ProgressStore['completions']) ?? {}) };
  for (const q of Object.values(state.quests)) {
    if (!isQualifyingCompletion(q.bestVerdict, q.bestScore)) continue;
    const existing = completions[q.problemId];
    if (!existing || existing.score < q.bestScore) {
      completions[q.problemId] = { problemId: q.problemId, verdict: q.bestVerdict, score: q.bestScore, completedAt: q.firstPassAt ?? q.updatedAt };
    }
  }
  target.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({ ...state, completions }));
  return state;
}

export function recordProgressEvent(event: ProgressEvent, storage?: Storage): ProgressOutcome {
  const outcome = applyProgressEvent(loadProgressState(storage), event);
  saveProgressState(outcome.state, storage);
  return outcome;
}

export { emptyProgress };

export function isQualifyingCompletion(verdict: Verdict, score: number): boolean {
  return (verdict === 'PASS' || verdict === 'PARTIAL') && score >= 70;
}

export function recordCompletion(
  problemId: string,
  verdict: Verdict,
  score: number,
  storage?: Storage,
  now: () => string = () => new Date().toISOString(),
): ProgressStore | null {
  if (!isQualifyingCompletion(verdict, score)) {
    return null;
  }

  const current = loadProgress(storage);
  const existing = current.completions[problemId];
  const nextCompletion: ProblemCompletion = {
    problemId,
    verdict,
    score,
    completedAt: now(),
  };

  if (existing && existing.score >= score) {
    return current;
  }

  const next: ProgressStore = {
    completions: {
      ...current.completions,
      [problemId]: nextCompletion,
    },
  };

  return saveProgress(next, storage);
}

export function isProblemCompleted(
  problemId: string,
  storage?: Storage,
  progress?: ProgressStore,
): boolean {
  const store = progress ?? loadProgress(storage);
  return problemId in store.completions;
}

export function getCompletion(
  problemId: string,
  storage?: Storage,
): ProblemCompletion | undefined {
  return loadProgress(storage).completions[problemId];
}

export function countCompletedByDifficulty(
  difficulty: Difficulty,
  problemIdsByDifficulty: (difficulty: Difficulty) => string[],
  storage?: Storage,
): { completed: number; total: number } {
  const store = loadProgress(storage);
  const ids = problemIdsByDifficulty(difficulty);
  const completed = ids.filter((id) => id in store.completions).length;
  return { completed, total: ids.length };
}

/**
 * Percent of qualifying completions in a difficulty tier (0–100).
 * When total is 0, returns 0.
 */
export function completionPercentByDifficulty(
  difficulty: Difficulty,
  problemIdsByDifficulty: (difficulty: Difficulty) => string[],
  storage?: Storage,
  progress?: ProgressStore,
): number {
  const store = progress ?? loadProgress(storage);
  const ids = problemIdsByDifficulty(difficulty);
  if (ids.length === 0) {
    return 0;
  }
  const completed = ids.filter((id) => id in store.completions).length;
  return Math.round((completed / ids.length) * 100);
}

export function resetProgress(storage?: Storage): void {
  resolveStorage(storage).removeItem(PROGRESS_STORAGE_KEY);
}
