import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { describe, expect, it } from 'vitest';
import authHandler from '../auth/http';
import { buildApp } from '../main';
import { LEADERBOARD_GONE_ACTION } from '../platform/retired';

const vercel = JSON.parse(readFileSync(resolve(__dirname, '../../../vercel.json'), 'utf8')) as {
  rewrites: { source: string; destination: string }[];
};

function fakeRes() {
  const out = { status: 0, body: undefined as unknown, headers: {} as Record<string, string> };
  const res = {
    setHeader(k: string, v: string) {
      out.headers[k.toLowerCase()] = v;
      return res;
    },
    status(code: number) {
      out.status = code;
      return res;
    },
    json(body: unknown) {
      out.body = body;
      return res;
    },
  };
  return { res: res as unknown as VercelResponse, out };
}

describe('ranking por tempo aposentado: /api/leaderboard responde 410', () => {
  it('na Vercel, sem função própria: as duas formas da rota reescrevem para o auth', () => {
    const dest = `/api/auth?action=${LEADERBOARD_GONE_ACTION}`;
    for (const source of ['/api/leaderboard', '/api/leaderboard/:path*']) {
      expect(vercel.rewrites).toContainEqual({ source, destination: dest });
    }
  });

  it('o handler do auth devolve 410 com o código, para GET e POST, sem tocar no KV', async () => {
    for (const method of ['GET', 'POST']) {
      const { res, out } = fakeRes();
      await authHandler({ method, query: { action: LEADERBOARD_GONE_ACTION }, headers: {} } as unknown as VercelRequest, res);
      expect(out.status).toBe(410);
      expect(out.body).toMatchObject({ code: 'TIME_RANKING_RETIRED' });
    }
  });

  it('no servidor local também', async () => {
    const app = await buildApp();
    const get = await app.inject({ method: 'GET', url: '/api/leaderboard/url-shortener?limit=1' });
    const post = await app.inject({ method: 'POST', url: '/api/leaderboard', payload: { problemId: 'url-shortener' } });
    expect(get.statusCode).toBe(410);
    expect(post.statusCode).toBe(410);
    expect(post.json()).toMatchObject({ code: 'TIME_RANKING_RETIRED' });
  });
});
