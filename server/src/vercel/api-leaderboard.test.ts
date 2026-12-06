import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { URL_SHORTENER_ID } from '@sdq/shared';
import { InMemoryLeaderboardStore } from '../leaderboard/store';
import {
  createLeaderboardService,
  resetLeaderboardEntryCounterForTests,
} from '../leaderboard/service';
import { handleLeaderboardRequest } from './api-leaderboard';
import { createAuthService } from '../auth/service';
import { KvUserStore, type AuthKvClient } from '../auth/kv-user-store';
import {
  buildSessionCookieHeader,
  signSessionToken,
} from '../auth/session-cookie';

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

async function authedAs(nick: string, userId: string) {
  const users = new KvUserStore(memoryKv());
  await users.upsertUser({
    userId,
    publicNickname: nick,
    createdAt: 't',
    updatedAt: 't',
  });
  await users.claimNickname(userId, nick);
  const authService = createAuthService({
    users,
    env: {
      AUTH_SECRET,
      AUTH_BASE_URL: 'http://localhost:4200',
      GOOGLE_CLIENT_ID: 'x',
      GOOGLE_CLIENT_SECRET: 'y',
    },
  });
  const cookie = buildSessionCookieHeader(
    await signSessionToken(userId, AUTH_SECRET),
    { secure: false },
  ).split(';')[0]!;
  return { authService, cookie };
}

describe('handleLeaderboardRequest', () => {
  let service: ReturnType<typeof createLeaderboardService>;

  beforeEach(() => {
    resetLeaderboardEntryCounterForTests();
    service = createLeaderboardService(new InMemoryLeaderboardStore());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects unsupported methods with 405', async () => {
    const result = await handleLeaderboardRequest({
      method: 'PUT',
      url: '/api/leaderboard',
      query: {},
      body: null,
      service,
    });
    expect(result.status).toBe(405);
  });

  it('POST answers 410 for anyone, signed in or not, and writes nothing (AD-066)', async () => {
    const a = await authedAs('fast_dev', 'u1');
    const body = { problemId: URL_SHORTENER_ID, playerNickname: 'fast_dev', elapsedMs: 60000, score: 85, verdict: 'PASS' };
    const signedIn = await handleLeaderboardRequest({ method: 'POST', url: '/api/leaderboard', query: {}, headers: { cookie: a.cookie }, body, service });
    const guest = await handleLeaderboardRequest({ method: 'POST', url: '/api/leaderboard', query: {}, body, service });
    expect(signedIn.status).toBe(410);
    expect(signedIn.body).toMatchObject({ code: 'TIME_RANKING_RETIRED' });
    expect(guest.status).toBe(410);
    expect(await service.list(URL_SHORTENER_ID, 10)).toEqual([]);
  });

  it('GET is public and still reads the entries stored before AD-066', async () => {
    await service.submit({ problemId: URL_SHORTENER_ID, playerNickname: 'fast_dev', elapsedMs: 60000, score: 85, verdict: 'PASS' });
    await service.submit({ problemId: URL_SHORTENER_ID, playerNickname: 'slow_dev', elapsedMs: 90000, score: 90, verdict: 'PASS' });
    const listed = await handleLeaderboardRequest({
      method: 'GET',
      url: `/api/leaderboard/${URL_SHORTENER_ID}`,
      query: { problemId: URL_SHORTENER_ID },
      body: null,
      service,
    });
    expect(listed.status).toBe(200);
    const out = listed.body as { problemId: string; entries: Array<{ playerNickname: string }> };
    expect(out.problemId).toBe(URL_SHORTENER_ID);
    expect(out.entries.map((e) => e.playerNickname)).toEqual(['fast_dev', 'slow_dev']);
  });

  it('returns 503 when KV store cannot be created and no service injected', async () => {
    const result = await handleLeaderboardRequest({
      method: 'GET',
      url: `/api/leaderboard/${URL_SHORTENER_ID}`,
      query: { problemId: URL_SHORTENER_ID },
      body: null,
      env: {},
    });
    expect(result.status).toBe(503);
  });

  it('answers 503 instead of crashing when the store fails while listing', async () => {
    const result = await handleLeaderboardRequest({
      method: 'GET',
      url: `/api/leaderboard/${URL_SHORTENER_ID}`,
      query: { problemId: URL_SHORTENER_ID },
      service: { ...service, list: async () => Promise.reject(new Error('KV timeout')) },
    });
    expect(result.status).toBe(503);
    expect(result.body).toMatchObject({ error: 'Service unavailable', message: 'KV timeout' });
  });

  it('logs the route and error when the store fails while listing', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await handleLeaderboardRequest({
      method: 'GET',
      url: `/api/leaderboard/${URL_SHORTENER_ID}`,
      query: { problemId: URL_SHORTENER_ID },
      service: { ...service, list: async () => Promise.reject(new TypeError('fetch failed')) },
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(JSON.parse(spy.mock.calls[0]![0] as string)).toEqual({
      level: 'error',
      route: 'GET /api/leaderboard/:problemId',
      errorName: 'TypeError',
      errorMessage: 'fetch failed',
    });
  });

  it('logs when the KV store cannot be created', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await handleLeaderboardRequest({
      method: 'GET',
      url: `/api/leaderboard/${URL_SHORTENER_ID}`,
      query: { problemId: URL_SHORTENER_ID },
      env: {},
    });
    expect(JSON.parse(spy.mock.calls[0]![0] as string)).toMatchObject({
      route: 'GET /api/leaderboard/:problemId',
      errorName: 'Error',
    });
  });
});
