import { loadPreferences, savePreferences } from '../storage/preferences';

export const MOTION_CHANGE_EVENT = 'sdq:motionchange';

function systemReduced(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** The player's explicit choice in Configurações, or null when the system preference decides. */
export function motionChoice(storage?: Storage): boolean | null {
  try {
    return loadPreferences(storage).reduceMotion;
  } catch {
    return null;
  }
}

/**
 * "Reduzir movimento": the player's choice in Configurações when there is one, else the system preference
 * (VFX.md §1.4). Every effect and every animation gate in the game asks here.
 */
export function isReducedMotion(storage?: Storage): boolean {
  return motionChoice(storage) ?? systemReduced();
}

/** Mirrors the choice on <html> so CSS can drop animations the system media query alone would keep. */
export function applyMotionPreference(storage?: Storage): void {
  if (typeof document === 'undefined') return;
  document.documentElement.toggleAttribute('data-reduce-motion', isReducedMotion(storage));
}

export function setReduceMotion(reduce: boolean, storage?: Storage): void {
  savePreferences({ reduceMotion: reduce }, storage);
  applyMotionPreference(storage);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(MOTION_CHANGE_EVENT, { detail: { reduce } }));
}

export type FxQualityChoice = 'auto' | 'high' | 'medium' | 'low' | 'off';
const QUALITY_CHOICES: readonly FxQualityChoice[] = ['auto', 'high', 'medium', 'low', 'off'];

/** "Efeitos" in Configurações: a fixed level, or `auto`. */
export function fxQualityChoice(storage?: Storage): FxQualityChoice {
  try {
    const stored = loadPreferences(storage).fxQuality;
    return QUALITY_CHOICES.includes(stored) ? stored : 'auto';
  } catch {
    return 'auto';
  }
}

export function setFxQuality(choice: FxQualityChoice, storage?: Storage): void {
  savePreferences({ fxQuality: choice }, storage);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(MOTION_CHANGE_EVENT, { detail: { quality: choice } }));
}
