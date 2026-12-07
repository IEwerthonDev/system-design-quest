import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LOCALE,
  getLocale,
  LOCALE_CHANGE_EVENT,
  LOCALE_STORAGE_KEY,
  setLocale,
} from './locale';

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

describe('locale preference storage', () => {
  let storage: MemoryStorage;

  beforeEach(() => {
    storage = new MemoryStorage();
  });

  it('returns pt-BR when unset', () => {
    expect(getLocale(storage)).toBe('pt-BR');
    expect(DEFAULT_LOCALE).toBe('pt-BR');
  });

  it('persists en and pt-BR only', () => {
    setLocale('en', storage);
    expect(storage.getItem(LOCALE_STORAGE_KEY)).toBe('en');
    expect(getLocale(storage)).toBe('en');

    setLocale('pt-BR', storage);
    expect(storage.getItem(LOCALE_STORAGE_KEY)).toBe('pt-BR');
    expect(getLocale(storage)).toBe('pt-BR');
  });

  it('falls back to pt-BR for invalid stored values', () => {
    storage.setItem(LOCALE_STORAGE_KEY, 'fr');
    expect(getLocale(storage)).toBe('pt-BR');

    storage.setItem(LOCALE_STORAGE_KEY, '');
    expect(getLocale(storage)).toBe('pt-BR');

    storage.setItem(LOCALE_STORAGE_KEY, 'pt');
    expect(getLocale(storage)).toBe('pt-BR');
  });

  it(`dispatches ${LOCALE_CHANGE_EVENT} on window when locale changes`, () => {
    const handler = vi.fn();
    window.addEventListener(LOCALE_CHANGE_EVENT, handler);
    setLocale('en', storage);
    expect(handler).toHaveBeenCalledTimes(1);
    const event = handler.mock.calls[0]?.[0] as CustomEvent<{ locale: string }>;
    expect(event.type).toBe(LOCALE_CHANGE_EVENT);
    expect(event.detail).toEqual({ locale: 'en' });

    setLocale('pt-BR', storage);
    expect(handler).toHaveBeenCalledTimes(2);
    window.removeEventListener(LOCALE_CHANGE_EVENT, handler);
  });
});

describe('getLocale without storage', () => {
  it('falls back to the default locale when storage throws', () => {
    const broken = { getItem: () => { throw new Error('blocked'); } } as unknown as Storage;
    expect(getLocale(broken)).toBe(DEFAULT_LOCALE);
  });
});
