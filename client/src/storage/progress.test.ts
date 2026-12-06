import { describe, expect, it, beforeEach } from 'vitest';
import { getProblem, missionTrack } from '@sdq/shared';
import { loadProgressState, PROGRESS_STORAGE_KEY, recordProgressEvent, resetProgress, saveProgressState } from './progress';

class MemoryStorage implements Storage {
  private store = new Map<string, string>();

  get length(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }

  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.store.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
}

describe('progress storage', () => {
  let storage: MemoryStorage;
  const raw = (): Record<string, unknown> => JSON.parse(storage.getItem(PROGRESS_STORAGE_KEY) ?? '{}') as Record<string, unknown>;
  const judged = (id: string, verdict: 'PASS' | 'PARTIAL', score: number, at = '2026-02-01T00:00:00.000Z') =>
    recordProgressEvent({ kind: 'judged', problem: getProblem(id)!, result: { verdict, score }, mode: 'study', findings: [], locale: 'pt-BR', at }, storage);

  beforeEach(() => {
    storage = new MemoryStorage();
    resetProgress(storage);
  });

  it('persists the v2 state to sdq-progress with no v1 completions next to it', () => {
    judged('chat-system', 'PASS', 90);
    expect(raw()).toMatchObject({ v: 2, quests: { 'chat-system': { bestScore: 90 } } });
    expect('completions' in raw()).toBe(false);
  });

  it('AD-067 C3: a v1 store migrates once on load (XP kept, seal from its PASS) and the completions map is dropped', () => {
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({ completions: { 'url-shortener': { problemId: 'url-shortener', verdict: 'PASS', score: 88, completedAt: '2026-01-01T00:00:00.000Z' } } }));
    const state = loadProgressState(storage);
    expect(state.quests['url-shortener']!.bestXp).toBe(88);
    expect(missionTrack(state).find((m) => m.id === 'url-shortener')!.sealed).toBe(true);
    expect('completions' in raw()).toBe(false);
    expect(loadProgressState(storage)).toEqual(state);
  });

  it('completions written next to a v2 state by an older build are merged in, then dropped', () => {
    judged('url-shortener', 'PASS', 90);
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({ ...raw(), completions: { 'chat-system': { problemId: 'chat-system', verdict: 'PASS', score: 90, completedAt: '2026-03-01T00:00:00.000Z' } } }));
    const after = loadProgressState(storage);
    expect(after.quests['url-shortener']!.bestXp).toBe(90);
    expect(after.quests['chat-system']!.bestXp).toBe(180);
    expect(after.achievements.first_seal).toBeDefined();
    expect('completions' in raw()).toBe(false);
  });

  it('missions v2: loading keeps an archived record with its XP, marks it legacy and grants veteran', () => {
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({ completions: { pastebin: { problemId: 'pastebin', verdict: 'PASS', score: 90, completedAt: '2026-01-01T00:00:00.000Z' } } }));
    const state = loadProgressState(storage, () => '2026-12-05T00:00:00.000Z');
    expect(state.quests.pastebin).toMatchObject({ bestXp: 90, legacy: true });
    expect(state.achievements.veteran).toBeDefined();
    expect(state.achievements.first_seal).toBe('2026-01-01T00:00:00.000Z');
  });

  it('corrupt v2 fields fall back to the completions', () => {
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({ v: 2, quests: 'nope', completions: { 'url-shortener': { verdict: 'PASS', score: 80 } } }));
    expect(loadProgressState(storage).quests['url-shortener']!.bestXp).toBe(80);
  });

  it('a stored state round-trips through save and load', () => {
    const state = judged('url-shortener', 'PARTIAL', 75).state;
    saveProgressState(state, storage);
    expect(loadProgressState(storage)).toEqual(state);
  });
});
