import { describe, expect, it, beforeEach } from 'vitest';
import { emptyProgress, getProblem } from '@sdq/shared';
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

  it('persists the v2 state to sdq-progress', () => {
    judged('chat-system', 'PASS', 90);
    expect(raw()).toMatchObject({ v: 2, quests: { 'chat-system': { bestScore: 90 } } });
  });

  it('a missing, older or corrupt store loads as a fresh start', () => {
    expect(loadProgressState(storage)).toEqual(emptyProgress());
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({ completions: { 'url-shortener': { verdict: 'PASS', score: 88 } } }));
    expect(loadProgressState(storage)).toEqual(emptyProgress());
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({ v: 2, quests: 'nope' }));
    expect(loadProgressState(storage)).toEqual(emptyProgress());
    storage.setItem(PROGRESS_STORAGE_KEY, '{not json');
    expect(loadProgressState(storage)).toEqual(emptyProgress());
  });

  it('a stored state round-trips through save and load', () => {
    const state = judged('url-shortener', 'PARTIAL', 75).state;
    saveProgressState(state, storage);
    expect(loadProgressState(storage)).toEqual(state);
  });
});
