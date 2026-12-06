import { describe, expect, it, vi } from 'vitest';
import { boardQueryFor, fetchRogueBoard, rogueSeedLink, submitRogueRun } from './rogue-api';
import { recordTestRun } from './rogue-run.test-helper';

function response(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

const { log } = recordTestRun(5);

describe('rogue-api: POST /api/rogue (RG-09 no cliente)', () => {
  it('sends only the log, with cookies, and reads the server score', async () => {
    const fetchFn = vi.fn().mockResolvedValue(response(200, { ok: true, score: 321, result: 'cashout', official: true, rank: 4 }));
    const res = await submitRogueRun(log, { fetchFn, baseUrl: '' });
    expect(res).toEqual({ status: 'verified', score: 321, result: 'cashout', official: true, rank: 4 });
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe('/api/rogue');
    expect(init).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(JSON.parse(init.body as string)).toEqual(log);
  });

  it('maps 401, 413, 422, 429 and 503', async () => {
    const run = (r: Response) => submitRogueRun(log, { fetchFn: vi.fn().mockResolvedValue(r), baseUrl: '' });
    expect(await run(response(401, { error: 'UNAUTHORIZED' }))).toEqual({ status: 'unauthenticated' });
    expect(await run(response(413, {}))).toEqual({ status: 'tooLarge' });
    expect(await run(response(422, { code: 'OFFER_MISMATCH', index: 3 }))).toEqual({ status: 'rejected', code: 'OFFER_MISMATCH', index: 3 });
    expect(await run(response(429, { error: 'RATE_LIMITED', retryAfterSec: 120 }, { 'retry-after': '900' }))).toEqual({ status: 'rateLimited', retryAfterSec: 900 });
    expect(await run(response(429, { retryAfterSec: 120 }))).toEqual({ status: 'rateLimited', retryAfterSec: 120 });
    expect(await run(response(503, { error: 'Service unavailable' }))).toEqual({ status: 'unavailable' });
  });

  it('a network error is "network", never a throw', async () => {
    expect(await submitRogueRun(log, { fetchFn: vi.fn().mockRejectedValue(new TypeError('offline')), baseUrl: '' })).toEqual({ status: 'network' });
  });
});

describe('rogue-api: rankings', () => {
  it('daily and seed boards, dropping malformed entries', async () => {
    const entry = { nickname: 'ana', score: 900, result: 'victory', rounds: 10, wounded: 1, createdAt: '2026-12-05T10:00:00.000Z' };
    const fetchFn = vi.fn().mockResolvedValue(response(200, { entries: [entry, { nickname: 1 }] }));
    expect(await fetchRogueBoard({ board: 'daily', date: '2026-12-05' }, { fetchFn, baseUrl: '' })).toEqual({ ok: true, entries: [entry] });
    expect(fetchFn.mock.calls[0]![0]).toBe('/api/rogue?board=daily&date=2026-12-05');
    await fetchRogueBoard({ board: 'seed', seed: 77, rules: 'v2' }, { fetchFn, baseUrl: '' });
    expect(fetchFn.mock.calls[1]![0]).toBe('/api/rogue?board=seed&seed=77&rules=v2');
    expect(await fetchRogueBoard({ board: 'seed', seed: 1, rules: 'v2' }, { fetchFn: vi.fn().mockResolvedValue(response(503, {})), baseUrl: '' })).toEqual({ ok: false, status: 'unavailable' });
    expect(await fetchRogueBoard({ board: 'seed', seed: 1, rules: 'v2' }, { fetchFn: vi.fn().mockRejectedValue(new Error('x')), baseUrl: '' })).toEqual({ ok: false, status: 'network' });
  });

  it('picks the board and the share link from the run', () => {
    const daily = { mode: 'daily' as const, dailyDate: '2026-12-05', seed: 9, rules: 'v2' as const };
    const free = { mode: 'free' as const, dailyDate: null, seed: 77, rules: 'v2' as const };
    expect(boardQueryFor(daily)).toEqual({ board: 'daily', date: '2026-12-05' });
    expect(boardQueryFor(free)).toEqual({ board: 'seed', seed: 77, rules: 'v2' });
    expect(rogueSeedLink('https://x.test/', daily)).toBe('https://x.test/play?ultimato=daily&date=2026-12-05');
    expect(rogueSeedLink('https://x.test', free)).toBe('https://x.test/play?ultimato=77&rules=v2');
  });
});
