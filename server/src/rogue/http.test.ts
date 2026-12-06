import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthService } from '../auth/service';
import { handleRogueRequest, ROGUE_BODY_LIMIT } from './http';
import { createRogueService } from './service';
import { InMemoryRogueStore, type RogueStore } from './store';
import { recordLog } from './test-logs';

const NOON = Date.parse('2026-12-05T12:00:00Z');
const auth = { requireUser: async () => ({ userId: 'u1', publicNickname: 'ana' }) } as unknown as AuthService;
const headers = { cookie: 'sdq_session=abc' };

function service(store: RogueStore = new InMemoryRogueStore()) {
  return createRogueService(store, () => NOON);
}

afterEach(() => vi.restoreAllMocks());

describe('POST /api/rogue', () => {
  it('401 without a cookie', async () => {
    expect((await handleRogueRequest({ method: 'POST', body: {}, service: service() })).status).toBe(401);
  });

  it('200 with the server score; a score in the body is ignored', async () => {
    const { log, state } = recordLog(5);
    const res = await handleRogueRequest({ method: 'POST', headers, body: { ...log, score: 1e9 }, service: service(), authService: auth });
    expect(res).toMatchObject({ status: 200, body: { ok: true, score: state.finalScore, official: true, rank: 1 } });
  });

  it('accepts a JSON string body', async () => {
    const { log } = recordLog(6);
    expect((await handleRogueRequest({ method: 'POST', headers, body: JSON.stringify(log), service: service(), authService: auth })).status).toBe(200);
    expect((await handleRogueRequest({ method: 'POST', headers, body: '{oops', service: service(), authService: auth })).status).toBe(400);
  });

  it('413 above 256 KB', async () => {
    const res = await handleRogueRequest({ method: 'POST', headers, body: {}, bodyBytes: ROGUE_BODY_LIMIT + 1, service: service(), authService: auth });
    expect(res.status).toBe(413);
  });

  it('422 with the code: choice outside the hand, locked component, invalid bless', async () => {
    const { log } = recordLog(7, { cashOutAt: 4 });
    const i = log.commands.findIndex((c) => c.kind === 'choose');
    const cmd = log.commands[i] as { kind: 'choose'; index: number; offered: string[] };
    const mismatch = { ...log, commands: log.commands.map((c, j) => (j === i ? { ...cmd, offered: [...cmd.offered].reverse() } : c)) };
    expect(await handleRogueRequest({ method: 'POST', headers, body: mismatch, service: service(), authService: auth })).toMatchObject({ status: 422, body: { code: 'OFFER_MISMATCH' } });
    const locked = { ...log, commands: [{ kind: 'seal', graph: { nodes: [{ id: 'c', type: 'kafka', label: '', position: { x: 0, y: 0 } }], edges: [] } }] };
    expect(await handleRogueRequest({ method: 'POST', headers, body: locked, service: service(), authService: auth })).toMatchObject({ status: 422, body: { code: 'LOCKED_COMPONENT' } });
    const bless = { ...log, commands: [{ kind: 'bless', index: null, offered: [] }] };
    expect(await handleRogueRequest({ method: 'POST', headers, body: bless, service: service(), authService: auth })).toMatchObject({ status: 422, body: { code: 'NOT_AT_BLESSING' } });
  });

  it('422 DAILY_EXPIRED for a daily run of another day', async () => {
    const { log } = recordLog(0, { daily: '2026-12-01' });
    expect(await handleRogueRequest({ method: 'POST', headers, body: log, service: service(), authService: auth })).toMatchObject({ status: 422, body: { code: 'DAILY_EXPIRED' } });
  });

  it('429 past the hourly limit', async () => {
    const svc = service();
    const { log } = recordLog(8);
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await handleRogueRequest({ method: 'POST', headers, body: log, service: svc, authService: auth })).status;
    expect(last).toBe(429);
  });

  it('503 and one JSON log line when KV fails', async () => {
    const lines: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((line: string) => lines.push(line));
    const broken = new InMemoryRogueStore();
    broken.incr = async () => {
      throw new Error('kv down');
    };
    const { log } = recordLog(9);
    expect((await handleRogueRequest({ method: 'POST', headers, body: log, service: service(broken), authService: auth })).status).toBe(503);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toMatchObject({ level: 'error', route: 'POST /api/rogue', errorMessage: 'kv down' });
    const noEnv = await handleRogueRequest({ method: 'GET', query: { board: 'daily', date: '2026-12-05' }, env: {} });
    expect(noEnv.status).toBe(503);
  });
});

describe('GET /api/rogue', () => {
  it('lists the daily board and the seed board without user ids', async () => {
    const store = new InMemoryRogueStore();
    const svc = service(store);
    const daily = recordLog(0, { daily: '2026-12-05' });
    await handleRogueRequest({ method: 'POST', headers, body: daily.log, service: svc, authService: auth });
    const free = recordLog(77);
    await handleRogueRequest({ method: 'POST', headers, body: free.log, service: svc, authService: auth });
    const d = await handleRogueRequest({ method: 'GET', query: { board: 'daily', date: '2026-12-05' }, service: svc });
    expect(d.status).toBe(200);
    expect(d.body.entries).toEqual([expect.objectContaining({ nickname: 'ana', score: daily.state.finalScore })]);
    expect(JSON.stringify(d.body)).not.toContain('u1');
    const s = await handleRogueRequest({ method: 'GET', query: { board: 'seed', seed: '77', rules: 'v2' }, service: svc });
    expect(s.body.entries).toHaveLength(1);
  });

  it('400 for a bad board, date, seed or rules; 405 for other methods', async () => {
    const svc = service();
    expect((await handleRogueRequest({ method: 'GET', query: { board: 'daily', date: '5/12' }, service: svc })).status).toBe(400);
    expect((await handleRogueRequest({ method: 'GET', query: { board: 'seed', seed: '-1', rules: 'v2' }, service: svc })).status).toBe(400);
    expect((await handleRogueRequest({ method: 'GET', query: { board: 'seed', seed: '1', rules: 'v0' }, service: svc })).status).toBe(400);
    expect((await handleRogueRequest({ method: 'GET', query: {}, service: svc })).status).toBe(400);
    expect((await handleRogueRequest({ method: 'DELETE', service: svc })).status).toBe(405);
  });
});
