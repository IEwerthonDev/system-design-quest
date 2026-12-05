import { beforeEach, describe, expect, it } from 'vitest';
import type { LeaderboardEntry } from '@sdq/shared';
import { resolveLeaderboardBoard } from './season';
import { createLeaderboardService, resetLeaderboardEntryCounterForTests } from './service';
import { InMemoryLeaderboardStore } from './store';
import { createKvLeaderboardStore, leaderboardKey, type KvLeaderboardClient } from './kv-store';
import { parseLeaderboardSubmitBody } from '../routes/leaderboard';
import { handleLeaderboardRequest } from '../vercel/api-leaderboard';

const old = (problemId: string, playerNickname: string, elapsedMs: number): LeaderboardEntry => ({
  id: `old-${playerNickname}`,
  problemId,
  playerNickname,
  elapsedMs,
  score: 90,
  verdict: 'PASS',
  createdAt: '2026-10-01T00:00:00.000Z',
});

const submit = { playerNickname: 'new_dev', elapsedMs: 300_000, score: 88, verdict: 'PASS' as const };

describe('ranking v2 and frozen Archive boards (MISSOES-V2 §6.2 item 9)', () => {
  let store: InMemoryLeaderboardStore;
  beforeEach(() => {
    resetLeaderboardEntryCounterForTests();
    store = new InMemoryLeaderboardStore();
    store.add(old('url-shortener', 'veteran_1', 100_000));
    store.add(old('pastebin', 'veteran_2', 90_000));
  });

  it('resolves the board: v2 by default, legacy readable, archived always legacy and frozen', () => {
    expect(resolveLeaderboardBoard('url-shortener')).toEqual({ ok: true, season: 'v2', frozen: false });
    expect(resolveLeaderboardBoard('url-shortener', 'legacy')).toEqual({ ok: true, season: 'legacy', frozen: true });
    expect(resolveLeaderboardBoard('pastebin', 'v2')).toEqual({ ok: true, season: 'legacy', frozen: true });
    expect(resolveLeaderboardBoard('url-shortener', 'beta')).toMatchObject({ ok: false, code: 'INVALID_SEASON' });
    expect(resolveLeaderboardBoard('nope')).toMatchObject({ ok: false, code: 'UNKNOWN_PROBLEM' });
  });

  it('kept missions: new runs go to a fresh v2 board; the old top stays under legacy', async () => {
    const service = createLeaderboardService(store);
    const r = await service.submit({ ...submit, problemId: 'url-shortener' }, () => '2026-12-06T00:00:00.000Z');
    expect(r.ok && r.entry.season).toBe('v2');
    expect((await service.list('url-shortener')).map((e) => e.playerNickname)).toEqual(['new_dev']);
    const legacy = await service.list('url-shortener', 50, 'legacy');
    expect(legacy.map((e) => [e.playerNickname, e.season])).toEqual([['veteran_1', 'legacy']]);
  });

  it('archived missions refuse new entries and keep their frozen board readable', async () => {
    const service = createLeaderboardService(store);
    expect(await service.submit({ ...submit, problemId: 'pastebin' })).toMatchObject({ ok: false, code: 'ARCHIVED_PROBLEM' });
    expect((await service.list('pastebin', 50, 'v2')).map((e) => e.playerNickname)).toEqual(['veteran_2']);
    expect(parseLeaderboardSubmitBody({ ...submit, problemId: 'pastebin' })).toMatchObject({ ok: false, code: 'ARCHIVED_PROBLEM' });
  });

  it('GET answers season and frozen for kept and archived missions', async () => {
    const service = createLeaderboardService(store);
    const archived = await handleLeaderboardRequest({ method: 'GET', query: { problemId: 'pastebin' }, service });
    expect(archived.status).toBe(200);
    expect(archived.body).toMatchObject({ problemId: 'pastebin', season: 'legacy', frozen: true });
    const kept = await handleLeaderboardRequest({ method: 'GET', query: { problemId: 'url-shortener', season: 'legacy' }, service });
    expect(kept.body).toMatchObject({ season: 'legacy', frozen: true, entries: [expect.objectContaining({ playerNickname: 'veteran_1' })] });
    const bad = await handleLeaderboardRequest({ method: 'GET', query: { problemId: 'url-shortener', season: 'x' }, service });
    expect(bad.status).toBe(400);
  });

  it('KV keeps the old key for legacy and writes v2 under lb:v2:<id>', async () => {
    const map = new Map<string, unknown>();
    const kv: KvLeaderboardClient = {
      async get<T>(k: string) { return (map.get(k) as T) ?? null; },
      async set(k: string, v: unknown) { map.set(k, v); return 'OK'; },
      async del(...ks: string[]) { ks.forEach((k) => map.delete(k)); return ks.length; },
    };
    map.set('lb:url-shortener', [old('url-shortener', 'veteran_1', 100_000)]);
    const service = createLeaderboardService(createKvLeaderboardStore({}, kv));
    await service.submit({ ...submit, problemId: 'url-shortener' });
    expect(leaderboardKey('url-shortener', 'v2')).toBe('lb:v2:url-shortener');
    expect((map.get('lb:v2:url-shortener') as LeaderboardEntry[]).map((e) => e.playerNickname)).toEqual(['new_dev']);
    expect((map.get('lb:url-shortener') as LeaderboardEntry[]).map((e) => e.playerNickname)).toEqual(['veteran_1']);
  });
});
