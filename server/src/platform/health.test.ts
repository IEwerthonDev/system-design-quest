import { describe, expect, it } from 'vitest';
import { checkHealth } from './health';
import { createFakeKv } from './fake-kv.test-helper';

const now = () => new Date('2026-12-05T12:00:00Z');

describe('saúde da API', () => {
  it('tudo configurado: ok, juiz com IA', async () => {
    const report = await checkHealth({
      kv: createFakeKv(),
      now,
      env: { LLM_API_KEY: 'sk-x', GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b', AUTH_SECRET: 'c' },
    });
    expect(report).toEqual({ status: 'ok', time: '2026-12-05T12:00:00.000Z', checks: { kv: 'ok', auth: 'ok', judge: 'ai' } });
  });

  it('KV caído vira degraded sem lançar', async () => {
    const kv = createFakeKv();
    kv.failing = true;
    const report = await checkHealth({ kv, now, env: {} });
    expect(report.status).toBe('degraded');
    expect(report.checks).toEqual({ kv: 'down', auth: 'not_configured', judge: 'structural' });
  });

  it('não vaza segredo nenhum no corpo', async () => {
    const report = await checkHealth({ kv: null, now, env: { LLM_API_KEY: 'sk-secret', AUTH_SECRET: 'shh' } });
    expect(JSON.stringify(report)).not.toMatch(/sk-secret|shh/);
  });
});
