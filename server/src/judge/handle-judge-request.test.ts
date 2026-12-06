import { afterEach, describe, expect, it } from 'vitest';
import { ARCHIVED_PROBLEM_IDS, getGoldenGraph, URL_SHORTENER_ID } from '@sdq/shared';
import { handleJudgeRequest } from './handle-judge-request';
import { resetRateLimitsForTests } from './rate-limit';
import { LlmParseError } from './parse-llm-json';
import { createConcurrencyGate } from '../platform/concurrency';

const TEST_IP = '203.0.113.55';

function validPayload(overrides: Record<string, unknown> = {}) {
  return {
    problemId: URL_SHORTENER_ID,
    requirements: { functional: ['Encurtar URL'], nonFunctional: [] },
    graph: getGoldenGraph('good'),
    mode: 'study',
    ...overrides,
  };
}

describe('handleJudgeRequest', () => {
  afterEach(() => {
    resetRateLimitsForTests();
  });

  it('returns 200 with mock in production when LLM_API_KEY is missing', async () => {
    const result = await handleJudgeRequest({
      body: validPayload(),
      ip: TEST_IP,
      env: { NODE_ENV: 'production' },
    });

    expect(result.status).toBe(200);
    expect(result.body).toEqual(
      expect.objectContaining({
        verdict: expect.any(String),
        score: expect.any(Number),
        scaleNarrative: expect.any(String),
      }),
    );
  });

  it('structural-only: shortener-good graph as chat-system returns FAIL with structural codes', async () => {
    const result = await handleJudgeRequest({
      body: validPayload({
        problemId: 'chat-system',
        graph: getGoldenGraph('good'),
      }),
      ip: TEST_IP,
      env: { NODE_ENV: 'test' },
    });

    expect(result.status).toBe(200);
    const body = result.body as {
      verdict: string;
      structuralCodes?: string[];
      criticalIssues: { severity?: string }[];
      scaleNarrative: string;
      summary: string;
      judgeDebate: { consensus: string };
    };
    expect(body.verdict).toBe('FAIL');
    expect(body.structuralCodes).toContain('missing_component');
    expect(body.criticalIssues.some((i) => i.severity === 'blocker')).toBe(true);
    expect(body.scaleNarrative.length).toBeGreaterThan(0);
    expect(body.summary).toMatch(/LLM_API_KEY|estrutural/i);
    expect(body.judgeDebate.consensus).toMatch(/LLM_API_KEY|estrutural/i);
    expect(body.judgeDebate.consensus).not.toMatch(/URL Shortener|encurtador/i);
  });

  it('refuses an archived mission with 400 ARCHIVED_PROBLEM, before any judging', async () => {
    for (const problemId of ARCHIVED_PROBLEM_IDS) {
      const result = await handleJudgeRequest({ body: validPayload({ problemId }), ip: TEST_IP, env: { NODE_ENV: 'test' } });
      expect(result.status).toBe(400);
      expect(result.body).toMatchObject({ code: 'ARCHIVED_PROBLEM' });
      expect((result.body as { message: string }).message).toContain(problemId);
    }
    const kept = await handleJudgeRequest({ body: validPayload({ problemId: 'rate-limiter' }), ip: TEST_IP, env: { NODE_ENV: 'test' } });
    expect(kept.status).toBe(200);
  });

  it('returns 400 for invalid body', async () => {
    const result = await handleJudgeRequest({
      body: validPayload({ problemId: 'missing-problem' }),
      ip: TEST_IP,
      env: { NODE_ENV: 'test' },
    });

    expect(result.status).toBe(400);
    expect(result.body).toEqual(
      expect.objectContaining({
        error: 'Invalid request',
        message: 'Unknown problemId: missing-problem',
      }),
    );
  });

  it('IA devolveu lixo: cai para a avaliação estrutural, marcada no header', async () => {
    const result = await handleJudgeRequest({
      body: validPayload(),
      ip: TEST_IP,
      env: { NODE_ENV: 'test' },
      kv: null,
      llmClient: {
        completeJson: async () => {
          throw new LlmParseError();
        },
      },
    });

    expect(result.status).toBe(200);
    expect(result.headers?.['X-Judge-Mode']).toBe('structural-fallback');
    expect(result.body).toEqual(expect.objectContaining({ verdict: expect.any(String), score: expect.any(Number) }));
  });

  it('IA fora do ar (erro de rede): também cai para a estrutural', async () => {
    const result = await handleJudgeRequest({
      body: validPayload(),
      ip: TEST_IP,
      env: { NODE_ENV: 'test' },
      kv: null,
      llmClient: { completeJson: async () => Promise.reject(new TypeError('fetch failed')) },
    });
    expect(result.status).toBe(200);
    expect(result.headers?.['X-Judge-Mode']).toBe('structural-fallback');
  });

  it('IA que não responde no prazo: estrutural, sem esperar a IA', async () => {
    const result = await handleJudgeRequest({
      body: validPayload(),
      ip: TEST_IP,
      env: { NODE_ENV: 'test' },
      kv: null,
      timeoutMs: 10,
      llmClient: { completeJson: () => new Promise(() => undefined) },
    });
    expect(result.status).toBe(200);
    expect(result.headers?.['X-Judge-Mode']).toBe('structural-fallback');
  });

  it('fila do juiz cheia: 503 JUDGE_BUSY com Retry-After', async () => {
    const gate = createConcurrencyGate({ maxConcurrent: 1, maxQueue: 0, queueTimeoutMs: 10, retryAfterSec: 12 });
    let release!: () => void;
    const hold = gate.run(() => new Promise<void>((r) => (release = r)));
    const result = await handleJudgeRequest({
      body: validPayload(),
      ip: TEST_IP,
      env: { NODE_ENV: 'test' },
      kv: null,
      gate,
      llmClient: { completeJson: async () => ({}) as never },
    });
    release();
    await hold;
    expect(result.status).toBe(503);
    expect(result.headers?.['Retry-After']).toBe('12');
    expect(result.body).toMatchObject({ code: 'JUDGE_BUSY' });
  });
});
