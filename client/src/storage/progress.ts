import {
  applyProgressEvent,
  emptyProgress,
  settleAchievements,
  sanitizeProgress,
  type ProgressEvent,
  type ProgressOutcome,
  type ProgressState,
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

/** Progression state v2 from `sdq-progress`; anything else (missing, corrupt) is a fresh start. */
export function loadProgressState(storage?: Storage, now: () => string = () => new Date().toISOString()): ProgressState {
  const raw = readRaw(resolveStorage(storage));
  return settleAchievements(sanitizeProgress(raw) ?? emptyProgress(), now()).state;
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
