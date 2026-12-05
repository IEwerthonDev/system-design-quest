import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyProgressEvent, emptyProgress, getProblem, totalXp, type ProgressState } from '@sdq/shared';
import { loadProgressState, saveProgressState } from '../storage/progress';
import { isProgressSynced, pushProgress, resetProgressSyncForTests, syncProgress } from './progress-sync';

class MemoryStorage implements Storage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

const judged = (id: string, score: number): ProgressState =>
  applyProgressEvent(emptyProgress(), { kind: 'judged', problem: getProblem(id)!, result: { verdict: 'PASS', score }, mode: 'study', findings: [{ code: 'SPOF' }], locale: 'pt-BR', at: '2026-12-01T00:00:00.000Z' }).state;

function response(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

describe('progress sync (F3 AC9)', () => {
  let storage: MemoryStorage;
  beforeEach(() => {
    storage = new MemoryStorage();
    resetProgressSyncForTests();
  });

  it('signed out: nothing is sent and local XP stays', async () => {
    saveProgressState(judged('url-shortener', 90), storage);
    const fetchFn = vi.fn().mockResolvedValue(response(401, { error: 'UNAUTHORIZED' }));
    expect(await syncProgress({ storage, fetchFn })).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(loadProgressState(storage).quests['url-shortener']!.bestXp).toBe(90);
    expect(isProgressSynced()).toBe(false);
    pushProgress(loadProgressState(storage), { fetchFn });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('signing in merges account and browser without losing local XP, then pushes the union', async () => {
    const local = judged('url-shortener', 90);
    saveProgressState(local, storage);
    const remote = judged('rate-limiter', 80);
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(response(200, { state: remote, xp: totalXp(remote) }))
      .mockImplementation(async (_url: string, init: RequestInit) => response(200, { state: JSON.parse(String(init.body)), xp: 0 }));
    const merged = await syncProgress({ storage, fetchFn });
    expect(merged!.quests['url-shortener']!.bestXp).toBe(90);
    expect(merged!.quests['rate-limiter']!.bestXp).toBe(80);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(fetchFn.mock.calls[1]![1]).toMatchObject({ method: 'PUT' });
    expect(loadProgressState(storage).quests['rate-limiter']!.bestXp).toBe(80);
    expect(isProgressSynced()).toBe(true);
  });

  it('does not PUT when the account already has everything', async () => {
    const remote = judged('url-shortener', 90);
    saveProgressState(remote, storage);
    const fetchFn = vi.fn().mockResolvedValue(response(200, { state: remote, xp: totalXp(remote) }));
    await syncProgress({ storage, fetchFn });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});
