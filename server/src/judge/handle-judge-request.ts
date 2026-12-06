import type { JudgeResult } from '@sdq/shared';
import { judgeStructuralOnly, judgeSubmission, UnknownProblemError } from './dual-judge';
import { createLlmClient } from './llm-client';
import { createMockLlmClient, shouldUseMock, type LlmClient } from './mock-llm-client';
import { parseJudgeRequestBody } from '../routes/judge-parse';
import { logRouteError } from '../observability/route-error-log';
import { BusyError, createConcurrencyGate, withGlobalSlot, type ConcurrencyGate } from '../platform/concurrency';
import { sharedKv, type KvCounterClient } from '../platform/kv';
import { withTimeout } from '../platform/timeout';

export interface JudgeHttpResponse {
  status: number;
  headers?: Record<string, string>;
  body: Record<string, unknown> | JudgeResult;
}

export interface HandleJudgeRequestOptions {
  body: unknown;
  ip: string;
  env?: NodeJS.ProcessEnv;
  llmClient?: LlmClient;
  /** Fila desta instância; padrão: a do módulo (JUDGE_MAX_CONCURRENT, padrão 4, fila de 8). */
  gate?: ConcurrencyGate;
  /** KV das vagas globais; padrão: o do ambiente (null sem KV). */
  kv?: KvCounterClient | null;
  /** Prazo do juiz de IA inteiro (as duas chamadas); passou, avaliação estrutural. */
  timeoutMs?: number;
}

export const JUDGE_MODE_HEADER = 'X-Judge-Mode';
const DEFAULT_JUDGE_TIMEOUT_MS = 40_000;

function positiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

let moduleGate: ConcurrencyGate | null = null;
function defaultGate(env: NodeJS.ProcessEnv): ConcurrencyGate {
  moduleGate ??= createConcurrencyGate({
    maxConcurrent: positiveInt(env.JUDGE_MAX_CONCURRENT, 4),
    maxQueue: 8,
    queueTimeoutMs: 8_000,
    retryAfterSec: 15,
  });
  return moduleGate;
}

function kvFrom(options: HandleJudgeRequestOptions, env: NodeJS.ProcessEnv): KvCounterClient | null {
  if (options.kv !== undefined) return options.kv;
  try {
    return sharedKv(env);
  } catch {
    return null;
  }
}

function invalid(message: string): JudgeHttpResponse {
  return { status: 400, body: { error: 'Invalid request', message } };
}

function structural(input: Parameters<typeof judgeStructuralOnly>[0], mode: string): JudgeHttpResponse {
  try {
    return { status: 200, headers: { [JUDGE_MODE_HEADER]: mode }, body: judgeStructuralOnly(input) };
  } catch (error) {
    if (error instanceof UnknownProblemError) return invalid(error.message);
    throw error;
  }
}

export function judgeBusyResponse(retryAfterSec: number): JudgeHttpResponse {
  return {
    status: 503,
    headers: { 'Retry-After': String(retryAfterSec) },
    body: {
      error: 'JUDGE_BUSY',
      code: 'JUDGE_BUSY',
      message: `Judge busy, try again in ${retryAfterSec} s.`,
      retryAfterSec,
    },
  };
}

/**
 * Lógica HTTP do juiz (Fastify e Vercel). Rate limit fica na borda (guarda da rota). Com IA: fila
 * curta por instância + vaga global no KV + prazo; IA falhou ou estourou o prazo, devolve a
 * avaliação estrutural determinística (AD-027) com `X-Judge-Mode: structural-fallback`.
 */
export async function handleJudgeRequest(options: HandleJudgeRequestOptions): Promise<JudgeHttpResponse> {
  const env = options.env ?? process.env;
  const parsed = parseJudgeRequestBody(options.body);
  if (!parsed.ok) {
    return {
      status: 400,
      body: parsed.code
        ? { error: 'Archived problem', code: parsed.code, message: parsed.message }
        : { error: 'Invalid request', message: parsed.message },
    };
  }

  // Mock / sem chave: só estrutural; nunca mapeia grafo qualquer para os níveis do encurtador (JR-02).
  if (shouldUseMock(env) && !options.llmClient) return structural(parsed.input, 'structural');
  const client = createJudgeLlmClient(env, options.llmClient);
  if (!client) return structural(parsed.input, 'structural');

  const gate = options.gate ?? defaultGate(env);
  const kv = kvFrom(options, env);
  const timeoutMs = options.timeoutMs ?? positiveInt(env.JUDGE_TIMEOUT_MS, DEFAULT_JUDGE_TIMEOUT_MS);
  try {
    const result: JudgeResult = await gate.run(() =>
      withGlobalSlot(
        {
          kv,
          key: 'slots:judge',
          max: positiveInt(env.JUDGE_GLOBAL_CONCURRENCY, 8),
          ttlSec: 120,
          retryAfterSec: 15,
          onKvError: (err) => logRouteError('judge slots kv', err),
        },
        () => withTimeout(judgeSubmission(parsed.input, client), timeoutMs, 'AI judge'),
      ),
    );
    return { status: 200, headers: { [JUDGE_MODE_HEADER]: 'ai' }, body: result };
  } catch (error) {
    if (error instanceof UnknownProblemError) return invalid(error.message);
    if (error instanceof BusyError) return judgeBusyResponse(error.retryAfterSec);
    logRouteError('POST /api/judge (AI)', error);
    return structural(parsed.input, 'structural-fallback');
  }
}

/** Hybrid LLM: mock when no key (incl. production) or JUDGE_USE_MOCK; else real client. */
export function createJudgeLlmClient(
  env: NodeJS.ProcessEnv = process.env,
  override?: LlmClient,
): LlmClient | null {
  if (override) {
    return override;
  }

  if (shouldUseMock(env)) {
    return createMockLlmClient();
  }

  const apiKey = env.LLM_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }

  return createLlmClient({
    apiKey,
    baseUrl: env.LLM_BASE_URL,
    model: env.LLM_MODEL,
    timeoutMs: positiveInt(env.LLM_TIMEOUT_MS, 30_000),
  });
}

