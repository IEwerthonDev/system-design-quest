import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyProgressEvent, emptyProgress, getProblem, totalXp, type ProgressState } from '@sdq/shared';
import { handleProgressRequest } from '../progress/service';
import { InMemoryProgressStore } from '../progress/store';
import { KvProgressStore } from '../progress/kv-store';
import { createAuthService } from '../auth/service';
import { KvUserStore, type AuthKvClient } from '../auth/kv-user-store';
import { buildSessionCookieHeader, signSessionToken } from '../auth/session-cookie';

const AUTH_SECRET = 'test-auth-secret-at-least-32-chars!!';

function memoryKv(): AuthKvClient {
  const map = new Map<string, unknown>();
  return {
    async get<T>(key: string) {
      return (map.has(key) ? (map.get(key) as T) : null) ?? null;
    },
    async set(key: string, value: unknown, opts?: { nx?: boolean }) {
      if (opts?.nx && map.has(key)) return null;
      map.set(key, value);
      return 'OK';
    },
    async del(...keys: string[]) {
      let n = 0;
      for (const k of keys) if (map.delete(k)) n += 1;
      return n;
    },
    async sadd() {
      return 0;
    },
    async smembers() {
      return [];
    },
    async srem() {
      return 0;
    },
  };
}

function judgedState(score: number): ProgressState {
  return applyProgressEvent(emptyProgress(), {
    kind: 'judged',
    problem: getProblem('url-shortener')!,
    result: { verdict: 'PASS', score },
    mode: 'study',
    findings: [{ code: 'SPOF' }],
    locale: 'pt-BR',
    at: '2026-12-01T10:00:00.000Z',
  }).state;
}

describe('/api/progress (F3 AC7)', () => {
  let authService: ReturnType<typeof createAuthService>;
  let cookie: string;
  beforeEach(async () => {
    const users = new KvUserStore(memoryKv());
    await users.upsertUser({ userId: 'u-alice', publicNickname: 'alice', createdAt: 't', updatedAt: 't' });
    await users.claimNickname('u-alice', 'alice');
    authService = createAuthService({
      users,
      env: { AUTH_SECRET, AUTH_BASE_URL: 'http://localhost:4200', GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'y' },
    });
    cookie = buildSessionCookieHeader(await signSessionToken('u-alice', AUTH_SECRET), { secure: false }).split(';')[0]!;
  });
  afterEach(() => vi.restoreAllMocks());

  it('PUT without a cookie → 401', async () => {
    const r = await handleProgressRequest({ method: 'PUT', body: judgedState(80), store: new InMemoryProgressStore(), authService });
    expect(r.status).toBe(401);
  });

  it('PUT merges, stores under the user and recomputes xp, ignoring a bogus xp field', async () => {
    const store = new InMemoryProgressStore();
    await store.put('u-alice', judgedState(90));
    const r = await handleProgressRequest({ method: 'PUT', headers: { cookie }, body: { ...judgedState(85), xp: 999_999 }, store, authService });
    expect(r.status).toBe(200);
    const state = r.body.state as ProgressState;
    expect(state.quests['url-shortener']!.bestXp).toBe(90);
    expect(r.body.xp).toBe(totalXp(state));
    expect(r.body.xp).not.toBe(999_999);
    expect(await store.get('u-alice')).toEqual(state);
    expect(await store.get('u-bob')).toBeNull();
    const g = await handleProgressRequest({ method: 'GET', headers: { cookie }, store, authService });
    expect(g.body.state).toEqual(state);
  });

  it('missions v2: archived records are accepted, kept with their XP, marked legacy, and veteran is granted', async () => {
    const store = new InMemoryProgressStore();
    const body = emptyProgress();
    body.quests.pastebin = { problemId: 'pastebin', bestScore: 88, bestVerdict: 'PASS', bestXp: 98, updatedAt: '2026-10-01T00:00:00.000Z', modes: ['study'], locales: ['pt-BR'], firstPassAt: '2026-10-01T00:00:00.000Z', sealed: true };
    body.achievements.first_seal = '2026-10-01T00:00:00.000Z';
    const before = totalXp(body);
    const now = () => '2026-12-05T00:00:00.000Z';
    const r = await handleProgressRequest({ method: 'PUT', headers: { cookie }, body, store, authService, now });
    expect(r.status).toBe(200);
    const state = r.body.state as ProgressState;
    expect(state.quests.pastebin).toMatchObject({ bestXp: 98, legacy: true });
    expect(state.achievements).toMatchObject({ first_seal: '2026-10-01T00:00:00.000Z', veteran: '2026-12-05T00:00:00.000Z' });
    expect(r.body.xp).toBe(before + 25);
    const g = await handleProgressRequest({ method: 'GET', headers: { cookie }, store, authService, now: () => '2027-01-01T00:00:00.000Z' });
    expect(g.body.state).toEqual(state);
  });

  it('oversized body → 413; malformed body → 400', async () => {
    const store = new InMemoryProgressStore();
    const big = await handleProgressRequest({ method: 'PUT', headers: { cookie, 'content-length': String(70 * 1024) }, body: judgedState(80), store, authService });
    expect(big.status).toBe(413);
    const bad = await handleProgressRequest({ method: 'PUT', headers: { cookie }, body: { v: 2, quests: [] }, store, authService });
    expect(bad.status).toBe(400);
  });

  it('KV failure → 503 and one JSON log line without the body', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = new KvProgressStore({
      get: async () => {
        throw new Error('KV timeout');
      },
      set: async () => 'OK',
    });
    const r = await handleProgressRequest({ method: 'PUT', headers: { cookie }, body: judgedState(80), store: broken, authService });
    expect(r.status).toBe(503);
    expect(spy).toHaveBeenCalledTimes(1);
    const line = JSON.parse(String(spy.mock.calls[0]![0])) as Record<string, unknown>;
    expect(line).toMatchObject({ route: 'PUT /api/progress', errorMessage: 'KV timeout' });
    expect(JSON.stringify(line)).not.toContain('url-shortener');
  });

  it('a missing KV config answers 503', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const r = await handleProgressRequest({ method: 'GET', headers: { cookie }, authService, env: {} });
    expect(r.status).toBe(503);
  });
});
