import { describe, expect, it, beforeEach } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  resetPreferences,
  savePreferences,
} from './preferences';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.data.clear();
  }
  getItem(key: string): string | null {
    return this.data.has(key) ? (this.data.get(key) ?? null) : null;
  }
  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

describe('preferences soundEnabled', () => {
  let storage: MemoryStorage;

  beforeEach(() => {
    storage = new MemoryStorage();
    resetPreferences(storage);
  });

  it('defaults soundEnabled to true', () => {
    expect(loadPreferences(storage).soundEnabled).toBe(true);
    expect(DEFAULT_PREFERENCES.soundEnabled).toBe(true);
  });

  it('persists soundEnabled mute toggle', () => {
    savePreferences({ soundEnabled: false }, storage);
    expect(loadPreferences(storage).soundEnabled).toBe(false);
    savePreferences({ soundEnabled: true }, storage);
    expect(loadPreferences(storage).soundEnabled).toBe(true);
  });

  it('keeps sound, reduce motion and effects quality; wrong values fall back and unknown fields are dropped', () => {
    storage.setItem('sdq-user-preferences', JSON.stringify({ soundEnabled: 'no', reduceMotion: 'x', fxQuality: 'ultra', extra: 1 }));
    expect(loadPreferences(storage)).toEqual(DEFAULT_PREFERENCES);
    savePreferences({ soundEnabled: false, reduceMotion: true, fxQuality: 'low' }, storage);
    expect(loadPreferences(storage)).toEqual({ ...DEFAULT_PREFERENCES, soundEnabled: false, reduceMotion: true, fxQuality: 'low' });
    storage.setItem('sdq-user-preferences', 'null');
    expect(loadPreferences(storage)).toEqual(DEFAULT_PREFERENCES);
  });

  it('keeps the palette and the colour-blind-safe states; an unknown palette falls back to none', () => {
    savePreferences({ palette: 'parchment', cvdStates: true }, storage);
    expect(loadPreferences(storage)).toMatchObject({ palette: 'parchment', cvdStates: true });
    storage.setItem('sdq-user-preferences', JSON.stringify({ palette: 'plasma', cvdStates: 'yes' }));
    expect(loadPreferences(storage)).toMatchObject({ palette: null, cvdStates: false });
  });

  it('keeps the display options; wrong values fall back to the defaults', () => {
    expect(loadPreferences(storage)).toMatchObject({ paletteMode: 'fixed', systemDark: 'amethyst', systemLight: 'parchment', glow: 'normal', textScale: 100, grid: 'visible' });
    savePreferences({ paletteMode: 'system', systemDark: 'frost', systemLight: 'sepia', glow: 'soft', textScale: 125, grid: 'hidden' }, storage);
    expect(loadPreferences(storage)).toMatchObject({ paletteMode: 'system', systemDark: 'frost', systemLight: 'sepia', glow: 'soft', textScale: 125, grid: 'hidden' });
    storage.setItem('sdq-user-preferences', JSON.stringify({ paletteMode: 'auto', systemDark: 'sepia', systemLight: 'frost', glow: 'max', textScale: 150, grid: 'dots' }));
    expect(loadPreferences(storage)).toMatchObject({ paletteMode: 'fixed', systemDark: 'amethyst', systemLight: 'parchment', glow: 'normal', textScale: 100, grid: 'visible' });
  });
});
