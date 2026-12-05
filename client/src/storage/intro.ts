import { DRAFT_STORAGE_KEY } from '../session/draft';
import { SESSIONS_STORAGE_KEY } from '../sessions/local-sessions';
import { NICKNAME_STORAGE_KEY } from './nickname';
import { PREFERENCES_STORAGE_KEY } from './preferences';
import { PROGRESS_STORAGE_KEY } from './progress';

export const INTRO_SEEN_KEY = 'sdq-intro-seen';
const AUTH_MERGE_PREFIX = 'sdq-auth-merge-answered:';

export interface IntroInputs {
  /** location.search, e.g. "?intro=1" */
  search: string;
  /** location.hash (share links start with "#") */
  hash?: string;
  storage?: Pick<Storage, 'getItem' | 'length' | 'key'> | null;
  /** Known signed-in state, when the caller already has it. */
  signedIn?: boolean;
}

function readJson(storage: IntroInputs['storage'], key: string): unknown {
  try {
    const raw = storage?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Anything that proves this browser has been here before (or signed in). */
export function hasPriorVisit(storage: IntroInputs['storage']): boolean {
  if (!storage) return false;
  if (storage.getItem(INTRO_SEEN_KEY)) return true;
  const prefs = readJson(storage, PREFERENCES_STORAGE_KEY) as { onboardingCompleted?: boolean } | null;
  if (prefs?.onboardingCompleted === true) return true;
  const sessions = readJson(storage, SESSIONS_STORAGE_KEY);
  if (Array.isArray(sessions) ? sessions.length > 0 : sessions && typeof sessions === 'object' && Object.keys(sessions).length > 0) {
    return true;
  }
  const progress = readJson(storage, PROGRESS_STORAGE_KEY) as { completions?: Record<string, unknown> } | null;
  if (progress?.completions && Object.keys(progress.completions).length > 0) return true;
  if (storage.getItem(DRAFT_STORAGE_KEY)) return true;
  if (storage.getItem(NICKNAME_STORAGE_KEY)) return true;
  for (let i = 0; i < storage.length; i += 1) {
    if (storage.key(i)?.startsWith(AUTH_MERGE_PREFIX)) return true;
  }
  return false;
}

/**
 * Landing rule (PLAN L1): show it with `?intro=1`, or on a first visit (no intro key, not signed
 * in, no local session/progress). Never on a share link (`#…`) or an OAuth return (`?auth=`).
 */
export function shouldShowIntro(inputs: IntroInputs): boolean {
  const params = new URLSearchParams(inputs.search);
  if (inputs.hash && inputs.hash.length > 1) return false;
  if (params.has('auth')) return false;
  if (params.get('intro') === '1') return true;
  if (inputs.signedIn) return false;
  return !hasPriorVisit(inputs.storage ?? null);
}

export function markIntroSeen(storage?: Pick<Storage, 'setItem'> | null): void {
  try {
    (storage ?? (typeof localStorage !== 'undefined' ? localStorage : null))?.setItem(INTRO_SEEN_KEY, '1');
  } catch {
    /* private mode: the landing simply shows again next time */
  }
}
