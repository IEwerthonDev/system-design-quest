import { describe, expect, it } from 'vitest';
import { INTRO_SEEN_KEY, markIntroSeen, shouldShowIntro } from './intro';

function memory(entries: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(entries));
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
  };
}

describe('shouldShowIntro (landing entry rule)', () => {
  it.each([
    ['first visit', { search: '', storage: memory() }, true],
    ['came back after seeing it', { search: '', storage: memory({ [INTRO_SEEN_KEY]: '1' }) }, false],
    ['signed in', { search: '', storage: memory(), signedIn: true }, false],
    ['has a local session', { search: '', storage: memory({ 'sdq-sessions': '[{"id":"s1"}]' }) }, false],
    ['has progress', { search: '', storage: memory({ 'sdq-progress': '{"completions":{"url-shortener":{}}}' }) }, false],
    ['has a draft', { search: '', storage: memory({ 'sdq-draft': '{}' }) }, false],
    ['old player who finished onboarding', { search: '', storage: memory({ 'sdq-user-preferences': '{"onboardingCompleted":true}' }) }, false],
    ['signed in before (merge prompt answered)', { search: '', storage: memory({ 'sdq-auth-merge-answered:u1': '1' }) }, false],
    ['?intro=1 reopens even after seen', { search: '?intro=1', storage: memory({ [INTRO_SEEN_KEY]: '1' }) }, true],
    ['?intro=1 reopens for signed-in', { search: '?intro=1', storage: memory(), signedIn: true }, true],
    ['share link never shows it', { search: '', hash: '#d=abc', storage: memory() }, false],
    ['OAuth return ?auth=ok never shows it', { search: '?auth=ok', storage: memory() }, false],
    ['empty sessions list still counts as first visit', { search: '', storage: memory({ 'sdq-sessions': '[]' }) }, true],
  ])('%s', (_name, inputs, expected) => {
    expect(shouldShowIntro(inputs)).toBe(expected);
  });

  it('markIntroSeen makes the next visit skip the landing', () => {
    const storage = memory();
    expect(shouldShowIntro({ search: '', storage })).toBe(true);
    markIntroSeen(storage);
    expect(shouldShowIntro({ search: '', storage })).toBe(false);
  });
});
