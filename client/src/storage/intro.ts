import {
  DRAFT_STORAGE_KEY,
  NICKNAME_STORAGE_KEY,
  PREFERENCES_STORAGE_KEY,
  PROGRESS_STORAGE_KEY,
  SESSIONS_STORAGE_KEY,
} from './keys';

export const INTRO_SEEN_KEY = 'sdq-intro-seen';
const AUTH_MERGE_PREFIX = 'sdq-auth-merge-answered:';

type VisitStorage = Pick<Storage, 'getItem' | 'length' | 'key'> | null | undefined;

function readJson(storage: VisitStorage, key: string): unknown {
  try {
    const raw = storage?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Anything that proves this browser has been here before (or signed in). */
export function hasPriorVisit(storage: VisitStorage): boolean {
  if (!storage) return false;
  if (storage.getItem(INTRO_SEEN_KEY)) return true;
  const prefs = readJson(storage, PREFERENCES_STORAGE_KEY) as { onboardingCompleted?: boolean } | null;
  if (prefs?.onboardingCompleted === true) return true;
  const sessions = readJson(storage, SESSIONS_STORAGE_KEY);
  if (Array.isArray(sessions) ? sessions.length > 0 : sessions && typeof sessions === 'object' && Object.keys(sessions).length > 0) {
    return true;
  }
  const progress = readJson(storage, PROGRESS_STORAGE_KEY) as { quests?: Record<string, unknown>; completions?: Record<string, unknown> } | null;
  if ([progress?.quests, progress?.completions].some((m) => m && typeof m === 'object' && Object.keys(m).length > 0)) return true;
  if (storage.getItem(DRAFT_STORAGE_KEY)) return true;
  if (storage.getItem(NICKNAME_STORAGE_KEY)) return true;
  for (let i = 0; i < storage.length; i += 1) {
    if (storage.key(i)?.startsWith(AUTH_MERGE_PREFIX)) return true;
  }
  return false;
}

export function markIntroSeen(storage?: Pick<Storage, 'setItem'> | null): void {
  try {
    (storage ?? (typeof localStorage !== 'undefined' ? localStorage : null))?.setItem(INTRO_SEEN_KEY, '1');
  } catch {
    /* private mode: the landing simply shows again next time */
  }
}
