import { describe, expect, it } from 'vitest';
import { HEALTH_URL, rankingProbeUrl, runStatusChecks } from './status-checks';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function fakeFetch(routes: Record<string, () => Response | Promise<Response>>): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    const key = url.startsWith(HEALTH_URL) ? 'health' : 'board';
    return routes[key]!();
  }) as typeof fetch;
}

describe('checagens da página /status', () => {
  it('o ranking é checado no Ultimato do dia (UTC), não na rota aposentada do ranking por tempo', async () => {
    const urls: string[] = [];
    await runStatusChecks(
      (async (input: RequestInfo | URL) => {
        urls.push(String(input));
        return json({ entries: [] });
      }) as typeof fetch,
      new Date('2026-12-06T23:30:00-03:00'),
    );
    expect(rankingProbeUrl(new Date('2026-12-06T23:30:00-03:00'))).toBe('/api/rogue?board=daily&date=2026-12-07');
    expect(urls).toContain('/api/rogue?board=daily&date=2026-12-07');
    expect(urls.some((u) => u.includes('/api/leaderboard'))).toBe(false);
  });

  it('tudo de pé', async () => {
    const result = await runStatusChecks(
      fakeFetch({
        health: () => json({ status: 'ok', checks: { kv: 'ok', auth: 'ok', judge: 'ai' } }),
        board: () => json({ entries: [] }),
      }),
    );
    expect(result.allOk).toBe(true);
    expect(result.rows.map((r) => [r.id, r.state, r.value])).toEqual([
      ['api', 'ok', 'ok'],
      ['kv', 'ok', 'ok'],
      ['auth', 'ok', 'ok'],
      ['judge', 'ok', 'judgeAi'],
      ['leaderboard', 'ok', 'ok'],
    ]);
  });

  it('KV caído: API instável, banco fora; login desligado não conta como falha', async () => {
    const result = await runStatusChecks(
      fakeFetch({
        health: () => json({ status: 'degraded', checks: { kv: 'down', auth: 'not_configured', judge: 'structural' } }),
        board: () => json({}, 503),
      }),
    );
    expect(result.allOk).toBe(false);
    const byId = Object.fromEntries(result.rows.map((r) => [r.id, r.state]));
    expect(byId).toEqual({ api: 'warn', kv: 'down', auth: 'off', judge: 'ok', leaderboard: 'down' });
  });

  it('rede fora: tudo que depende do servidor aparece fora do ar, sem lançar', async () => {
    const result = await runStatusChecks((async () => Promise.reject(new TypeError('offline'))) as typeof fetch);
    expect(result.rows.find((r) => r.id === 'api')?.state).toBe('down');
    expect(result.allOk).toBe(false);
  });

  it('429 da checagem vira "instável", não "fora do ar"', async () => {
    const result = await runStatusChecks(fakeFetch({ health: () => json({}, 429), board: () => json({}, 429) }));
    expect(result.rows.find((r) => r.id === 'api')).toMatchObject({ state: 'warn', value: 'busy' });
    expect(result.rows.find((r) => r.id === 'leaderboard')).toMatchObject({ state: 'warn', value: 'busy' });
  });
});
