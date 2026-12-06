import { describe, expect, it } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { signSessionToken } from '../auth/session-cookie';
import { createRateLimiter } from './rate-limit';
import { withApiGuard, type ApiPolicy } from './request-guard';

interface FakeRes {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
  headersSent: boolean;
}

function call(
  guarded: (req: VercelRequest, res: VercelResponse) => Promise<void>,
  req: { method?: string; headers?: Record<string, string>; body?: unknown },
): Promise<FakeRes> {
  const out: FakeRes = { statusCode: 200, headers: {}, body: undefined, headersSent: false };
  const res = {
    setHeader(k: string, v: string) {
      out.headers[k.toLowerCase()] = String(v);
      return res;
    },
    status(code: number) {
      out.statusCode = code;
      return res;
    },
    json(body: unknown) {
      out.body = body;
      out.headersSent = true;
      return res;
    },
    get headersSent() {
      return out.headersSent;
    },
  } as unknown as VercelResponse;
  return guarded({ headers: {}, ...req } as unknown as VercelRequest, res).then(() => out);
}

const ok = async (_req: VercelRequest, res: VercelResponse) => {
  res.status(200).json({ ok: true });
};

const policy: ApiPolicy = { name: 't', methods: ['POST'], maxBodyBytes: 100, ipLimits: [{ windowSec: 60, max: 2 }] };
const deps = () => ({ env: {}, limiter: createRateLimiter({ kv: null, now: () => 1_000_000 }) });

describe('guarda das rotas /api', () => {
  it('método errado: 405 com Allow', async () => {
    const res = await call(withApiGuard(policy, ok, deps()), { method: 'GET' });
    expect(res.statusCode).toBe(405);
    expect(res.headers.allow).toBe('POST');
  });

  it('corpo acima do limite: 413, sem chamar o handler', async () => {
    let called = false;
    const guarded = withApiGuard(policy, async (r, s) => { called = true; await ok(r, s); }, deps());
    const res = await call(guarded, { method: 'POST', body: { text: 'x'.repeat(200) } });
    expect(res.statusCode).toBe(413);
    expect(called).toBe(false);
  });

  it('content-length declarado acima do limite também é 413', async () => {
    const res = await call(withApiGuard(policy, ok, deps()), { method: 'POST', headers: { 'content-length': '5000' } });
    expect(res.statusCode).toBe(413);
  });

  it('passou do limite por IP: 429 com Retry-After e no-store', async () => {
    const guarded = withApiGuard(policy, ok, deps());
    const req = { method: 'POST', headers: { 'x-forwarded-for': '7.7.7.7, 10.0.0.1' }, body: {} };
    await call(guarded, req);
    await call(guarded, req);
    const res = await call(guarded, req);
    expect(res.statusCode).toBe(429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toMatchObject({ error: 'RATE_LIMITED' });
    const other = await call(guarded, { ...req, headers: { 'x-forwarded-for': '8.8.8.8' } });
    expect(other.statusCode).toBe(200);
  });

  it('usuário logado é limitado pela conta mesmo trocando de IP', async () => {
    const secret = 'test-secret-test-secret-test-secret';
    const token = await signSessionToken('user-1', secret);
    const userPolicy: ApiPolicy = { ...policy, ipLimits: [{ windowSec: 60, max: 100 }], userLimits: [{ windowSec: 60, max: 1 }] };
    const guarded = withApiGuard(userPolicy, ok, { ...deps(), env: { AUTH_SECRET: secret } });
    const cookie = `sdq_session=${token}`;
    expect((await call(guarded, { method: 'POST', headers: { cookie, 'x-real-ip': '1.1.1.1' } })).statusCode).toBe(200);
    expect((await call(guarded, { method: 'POST', headers: { cookie, 'x-real-ip': '2.2.2.2' } })).statusCode).toBe(429);
  });

  it('rota autenticada/escrita sai no-store; leitura pública sai com s-maxage e stale-while-revalidate', async () => {
    const write = await call(withApiGuard(policy, ok, deps()), { method: 'POST', body: {} });
    expect(write.headers['cache-control']).toBe('no-store');
    const read: ApiPolicy = {
      name: 'r', methods: ['GET'], maxBodyBytes: 10, ipLimits: [{ windowSec: 60, max: 9 }],
      publicCache: { sMaxAgeSec: 30, staleWhileRevalidateSec: 300 },
    };
    const res = await call(withApiGuard(read, ok, deps()), { method: 'GET' });
    expect(res.headers['cache-control']).toBe('public, max-age=0, s-maxage=30, stale-while-revalidate=300');
  });

  it('erro numa leitura pública não fica em cache na CDN', async () => {
    const read: ApiPolicy = {
      name: 'r', methods: ['GET'], maxBodyBytes: 10, ipLimits: [{ windowSec: 60, max: 9 }],
      publicCache: { sMaxAgeSec: 30, staleWhileRevalidateSec: 300 },
    };
    const res = await call(withApiGuard(read, async (_q, s) => { s.status(503).json({}); }, deps()), { method: 'GET' });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('exceção no handler vira 500 em JSON, sem derrubar a função', async () => {
    const res = await call(withApiGuard(policy, async () => { throw new Error('boom'); }, deps()), { method: 'POST', body: {} });
    expect(res.statusCode).toBe(500);
    expect(res.body).toMatchObject({ error: 'Internal error' });
  });
});
