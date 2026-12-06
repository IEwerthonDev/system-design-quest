import { describe, expect, it } from 'vitest';
import { hasPriorVisit, INTRO_SEEN_KEY, markIntroSeen } from './intro';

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

describe('hasPriorVisit (the landing CTA turns into "Continuar jogando")', () => {
  it.each([
    ['first visit', memory(), false],
    ['played before', memory({ [INTRO_SEEN_KEY]: '1' }), true],
    ['has a local session', memory({ 'sdq-sessions': '{"sessions":[{"id":"s1"}]}' }), true],
    ['has progress', memory({ 'sdq-progress': '{"v":2,"quests":{"url-shortener":{}}}' }), true],
    ['has a draft', memory({ 'sdq-draft': '{}' }), true],
    ['only sound preferences saved', memory({ 'sdq-user-preferences': '{"soundEnabled":false}' }), false],
    ['signed in before (merge prompt answered)', memory({ 'sdq-auth-merge-answered:u1': '1' }), true],
    ['empty sessions list still counts as first visit', memory({ 'sdq-sessions': '{"sessions":[]}' }), false],
  ])('%s', (_name, storage, expected) => {
    expect(hasPriorVisit(storage)).toBe(expected);
  });

  it('markIntroSeen counts as a prior visit', () => {
    const storage = memory();
    markIntroSeen(storage);
    expect(hasPriorVisit(storage)).toBe(true);
  });
});
