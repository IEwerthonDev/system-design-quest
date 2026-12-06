import {
  applyProgressEvent,
  emptyProgress,
  mergeProgress,
  migrateMissionsV2,
  migrateV1,
  sanitizeProgress,
  type ProgressEvent,
  type ProgressOutcome,
  type ProgressState,
  type V1Completion,
} from '@sdq/shared';

import { PROGRESS_STORAGE_KEY } from './keys';
export { PROGRESS_STORAGE_KEY };

function resolveStorage(storage?: Storage): Storage {
  if (storage) {
    return storage;
  }
  if (typeof localStorage === 'undefined') {
    throw new Error('localStorage is not available');
  }
  return localStorage;
}

function readRaw(target: Storage): Record<string, unknown> {
  try {
    const parsed = JSON.parse(target.getItem(PROGRESS_STORAGE_KEY) ?? '{}') as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Progression state v2 from `sdq-progress`. The old v1 `completions` map is merged in once and
 * dropped from storage on that same load (AD-067); nothing earned is lost.
 */
export function loadProgressState(storage?: Storage, now: () => string = () => new Date().toISOString()): ProgressState {
  const target = resolveStorage(storage);
  const raw = readRaw(target);
  const v2 = raw.v === 2 ? sanitizeProgress(raw) : null;
  if (!('completions' in raw)) return migrateMissionsV2(v2 ?? emptyProgress(), now()).state;
  const completions = (raw.completions && typeof raw.completions === 'object' ? raw.completions : {}) as Record<string, V1Completion>;
  const fromV1 = migrateV1({ completions });
  const state = migrateMissionsV2(v2 ? mergeProgress(v2, fromV1) : fromV1, now()).state;
  saveProgressState(state, target);
  return state;
}

export function saveProgressState(state: ProgressState, storage?: Storage): ProgressState {
  resolveStorage(storage).setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state));
  return state;
}

export function recordProgressEvent(event: ProgressEvent, storage?: Storage): ProgressOutcome {
  const outcome = applyProgressEvent(loadProgressState(storage), event);
  saveProgressState(outcome.state, storage);
  return outcome;
}

export { emptyProgress };

export function resetProgress(storage?: Storage): void {
  resolveStorage(storage).removeItem(PROGRESS_STORAGE_KEY);
}
