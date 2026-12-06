export type ExperienceLevel = 'beginner' | 'experienced';

import { PREFERENCES_STORAGE_KEY } from './keys';
export { PREFERENCES_STORAGE_KEY };

export interface UserPreferences {
  onboardingCompleted: boolean;
  experienceLevel: ExperienceLevel | null;
  guidedModeRequested: boolean;
  libraryUnlocked: boolean;
  soundEnabled: boolean;
  /** "Reduzir movimento": null follows the system preference. */
  reduceMotion: boolean | null;
  /** "Efeitos": `auto` picks by device and steps down if frames get slow. */
  fxQuality: 'auto' | 'high' | 'medium' | 'low' | 'off';
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  onboardingCompleted: false,
  experienceLevel: null,
  guidedModeRequested: false,
  libraryUnlocked: false,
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
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
    };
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

export function shouldShowOnboarding(preferences?: UserPreferences): boolean {
  const prefs = preferences ?? loadPreferences();
  return !prefs.onboardingCompleted;
}

export function completeOnboardingSkip(storage?: Storage): UserPreferences {
  return savePreferences(
    {
      onboardingCompleted: true,
      experienceLevel: 'experienced',
      guidedModeRequested: false,
    },
    storage,
  );
}

export function completeOnboardingBeginner(storage?: Storage): UserPreferences {
  return savePreferences(
    {
      onboardingCompleted: true,
      experienceLevel: 'beginner',
      guidedModeRequested: true,
    },
    storage,
  );
}

export function completeOnboardingExperienced(storage?: Storage): UserPreferences {
  return savePreferences(
    {
      onboardingCompleted: true,
      experienceLevel: 'experienced',
      guidedModeRequested: false,
    },
    storage,
  );
}

export function unlockProblemLibrary(storage?: Storage): UserPreferences {
  return savePreferences({ libraryUnlocked: true }, storage);
}

export function isProblemLibraryUnlocked(preferences?: UserPreferences): boolean {
  const prefs = preferences ?? loadPreferences();
  return prefs.libraryUnlocked;
}

/** Prepare prefs so the next bootstrap starts the guided URL Shortener tutorial. */
export function requestRedoTutorial(storage?: Storage): UserPreferences {
  return savePreferences(
    {
      onboardingCompleted: true,
      experienceLevel: 'beginner',
      guidedModeRequested: true,
      libraryUnlocked: false,
    },
    storage,
  );
}

/** Clear onboarding completion so the next bootstrap shows onboarding. */
export function requestReplayOnboarding(storage?: Storage): UserPreferences {
  return savePreferences(
    {
      onboardingCompleted: false,
      experienceLevel: null,
      guidedModeRequested: false,
      libraryUnlocked: false,
    },
    storage,
  );
}

export function setSoundEnabled(enabled: boolean, storage?: Storage): UserPreferences {
  return savePreferences({ soundEnabled: enabled }, storage);
}
