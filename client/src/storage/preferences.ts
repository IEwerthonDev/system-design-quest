import { PREFERENCES_STORAGE_KEY } from './keys';
export { PREFERENCES_STORAGE_KEY };

export interface UserPreferences {
  soundEnabled: boolean;
  /** "Reduzir movimento": null follows the system preference. */
  reduceMotion: boolean | null;
  /** "Efeitos": `auto` picks by device and steps down if frames get slow. */
  fxQuality: 'auto' | 'high' | 'medium' | 'low' | 'off';
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  soundEnabled: true,
  reduceMotion: null,
  fxQuality: 'auto',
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

function clonePreferences(preferences: UserPreferences): UserPreferences {
  return { ...preferences };
}

export function loadPreferences(storage?: Storage): UserPreferences {
  const target = resolveStorage(storage);
  const raw = target.getItem(PREFERENCES_STORAGE_KEY);
  if (!raw) {
    return clonePreferences(DEFAULT_PREFERENCES);
  }

  try {
    const parsed = JSON.parse(raw) as Partial<UserPreferences> | null;
    return { soundEnabled: typeof parsed?.soundEnabled === 'boolean' ? parsed.soundEnabled : DEFAULT_PREFERENCES.soundEnabled };
  } catch {
    return clonePreferences(DEFAULT_PREFERENCES);
  }
}

export function savePreferences(
  update: Partial<UserPreferences>,
  storage?: Storage,
): UserPreferences {
  const target = resolveStorage(storage);
  const next = {
    ...loadPreferences(target),
    ...update,
  };
  target.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function resetPreferences(storage?: Storage): void {
  resolveStorage(storage).removeItem(PREFERENCES_STORAGE_KEY);
}

export function setSoundEnabled(enabled: boolean, storage?: Storage): UserPreferences {
  return savePreferences({ soundEnabled: enabled }, storage);
}
