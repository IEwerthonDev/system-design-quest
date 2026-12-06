import { describe, expect, it } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { AuthService } from '../auth/service';
import { signSessionToken } from '../auth/session-cookie';
import { createRateLimiter } from '../platform/rate-limit';
import { ROGUE_SUBMITS_PER_HOUR } from '../platform/policies';
import { createRogueService } from '../rogue/service';
import { InMemoryRogueStore } from '../rogue/store';
import { recordLog } from '../rogue/test-logs';
import { createRogueRoute } from './api-rogue';

const SECRET = 'test-secret-test-secret-test-secret';
const NOON = Date.parse('2026-12-05T12:00:00Z');

interface FakeRes {
  statusCode: number;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function call(route: ReturnType<typeof createRogueRoute>, req: { method: string; headers?: Record<string, string>; body?: unknown; query?: Record<string, string> }): Promise<FakeRes> {
  const out: FakeRes = { statusCode: 200, headers: {}, body: {} };
  let sent = false;
  const res = {
    setHeader(k: string, v: string) {
      out.headers[k.toLowerCase()] = String(v);
      return res;
    },
    status(code: number) {
      out.statusCode = code;
      return res;
    },
    json(body: Record<string, unknown>) {
      out.body = body;
      sent = true;
      return res;
    },
    get headersSent() {
      return sent;
    },
  } as unknown as VercelResponse;
  return route({ headers: {}, query: {}, ...req } as unknown as VercelRequest, res).then(() => out);
}

function setup(userId = 'u1') {
  let now = NOON;
  const auth = { requireUser: async () => ({ userId, publicNickname: 'ana' }) } as unknown as AuthService;
  const route = createRogueRoute({
    env: { AUTH_SECRET: SECRET },
    limiter: createRateLimiter({ kv: null, now: () => now }),
    service: createRogueService(new InMemoryRogueStore(), () => NOON),
    authService: auth,
  });
  return { route, advance: (ms: number) => (now += ms) };
}

describe('api/rogue com a guarda padrão (AD-058)', () => {
  it(`aceita ${ROGUE_SUBMITS_PER_HOUR} envios por usuário na hora e o seguinte é 429 com Retry-After`, async () => {
    const { route, advance } = setup();
    const cookie = `sdq_session=${await signSessionToken('u1', SECRET)}`;
    const { log } = recordLog(8);
    for (let i = 0; i < ROGUE_SUBMITS_PER_HOUR; i++) {
      advance(61_000);
      const res = await call(route, { method: 'POST', headers: { cookie, 'x-real-ip': `9.9.9.${i}` }, body: log });
      expect(res.statusCode).toBe(200);
    }
    advance(61_000);
    const blocked = await call(route, { method: 'POST', headers: { cookie, 'x-real-ip': '9.9.9.99' }, body: log });
    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(blocked.body).toMatchObject({ error: 'RATE_LIMITED' });
    advance(3_600_000);
    expect((await call(route, { method: 'POST', headers: { cookie, 'x-real-ip': '9.9.9.100' }, body: log })).statusCode).toBe(200);
  });

  it('401 sem cookie e 413 acima de 256 KB', async () => {
    const { route } = setup();
    expect((await call(route, { method: 'POST', body: {} })).statusCode).toBe(401);
    expect((await call(route, { method: 'POST', headers: { 'content-length': String(256 * 1024 + 1) }, body: {} })).statusCode).toBe(413);
  });

  it('GET do ranking passa pela guarda de leitura com cache público', async () => {
    const { route } = setup();
    const res = await call(route, { method: 'GET', query: { board: 'daily', date: '2026-12-05' } });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toContain('s-maxage=30');
    expect((await call(route, { method: 'DELETE' })).statusCode).toBe(405);
  });
});
