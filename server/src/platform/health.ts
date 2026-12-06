import type { KvCounterClient } from './kv';
import { withTimeout } from './timeout';

export type CheckState = 'ok' | 'down' | 'not_configured';

export interface HealthReport {
  status: 'ok' | 'degraded';
  time: string;
  checks: {
    /** Upstash/KV: sessões, ranking, progresso e rate limit global. */
    kv: CheckState;
    /** Login com Google configurado. */
    auth: CheckState;
    /** `ai`: juiz e mentor chamam a IA com a chave do servidor; `structural`: avaliação local determinística. */
    judge: 'ai' | 'structural';
  };
}

export interface HealthOptions {
  env?: NodeJS.ProcessEnv;
  kv?: KvCounterClient | null;
  now?: () => Date;
  timeoutMs?: number;
}

/** Saúde da API para a página /status: nunca devolve segredo, só estados. KV fora = `degraded`, não erro. */
export async function checkHealth(options: HealthOptions = {}): Promise<HealthReport> {
  const env = options.env ?? process.env;
  let kv: CheckState = 'not_configured';
  if (options.kv) {
    try {
      await withTimeout(options.kv.ping(), options.timeoutMs ?? 800, 'health KV');
      kv = 'ok';
    } catch {
      kv = 'down';
    }
  }
  const auth: CheckState =
    env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim() && env.AUTH_SECRET?.trim() ? 'ok' : 'not_configured';
  const judge = env.LLM_API_KEY?.trim() && env.JUDGE_USE_MOCK !== 'true' ? 'ai' : 'structural';
  return {
    status: kv === 'down' ? 'degraded' : 'ok',
    time: (options.now?.() ?? new Date()).toISOString(),
    checks: { kv, auth, judge },
  };
}
