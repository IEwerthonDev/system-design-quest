import type { KvCounterClient } from './kv';
import { withTimeout } from './timeout';

/** Janela fixa: no máximo `max` requisições a cada `windowSec` segundos. */
export interface RateWindow {
  windowSec: number;
  max: number;
  /** true: conta também no KV, entre todas as instâncias (1 comando por requisição). false: só nesta instância. */
  global?: boolean;
}

export interface RateHit {
  key: string;
  windowMs: number;
}

export interface RateCount {
  count: number;
  resetInMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSec: number;
  /** De onde veio a contagem que decidiu: o KV global ou a memória desta instância. */
  source: 'kv' | 'memory';
}

const MEMORY_MAX_KEYS = 10_000;

/** Contador em memória por instância: fallback quando o KV cai e primeiro filtro barato. */
export class MemoryRateStore {
  private readonly buckets = new Map<string, { count: number; resetAtMs: number }>();

  hit(hits: RateHit[], nowMs: number): RateCount[] {
    if (this.buckets.size > MEMORY_MAX_KEYS) this.prune(nowMs);
    return hits.map(({ key, windowMs }) => {
      let bucket = this.buckets.get(key);
      if (!bucket || bucket.resetAtMs <= nowMs) {
        bucket = { count: 0, resetAtMs: nowMs + windowMs };
        this.buckets.set(key, bucket);
      }
      bucket.count += 1;
      return { count: bucket.count, resetInMs: bucket.resetAtMs - nowMs };
    });
  }

  peek(hits: RateHit[], nowMs: number): RateCount[] {
    return hits.map(({ key }) => {
      const bucket = this.buckets.get(key);
      if (!bucket || bucket.resetAtMs <= nowMs) return { count: 0, resetInMs: 0 };
      return { count: bucket.count, resetInMs: bucket.resetAtMs - nowMs };
    });
  }

  clear(): void {
    this.buckets.clear();
  }

  get size(): number {
    return this.buckets.size;
  }

  private prune(nowMs: number): void {
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAtMs <= nowMs) this.buckets.delete(key);
    }
    if (this.buckets.size <= MEMORY_MAX_KEYS) return;
    let excess = this.buckets.size - MEMORY_MAX_KEYS / 2;
    for (const key of this.buckets.keys()) {
      if (excess-- <= 0) break;
      this.buckets.delete(key);
    }
  }
}

/**
 * Janela fixa no KV com a chave do balde (`<key>:<início>`): 1 INCR por requisição e 1 EXPIRE
 * só quando o balde nasce. EVAL sairia mais caro (o Upstash cobra cada chamada dentro do script).
 */
export async function kvHit(kv: KvCounterClient, hits: RateHit[], nowMs: number): Promise<RateCount[]> {
  return Promise.all(
    hits.map(async ({ key, windowMs }) => {
      const start = Math.floor(nowMs / windowMs) * windowMs;
      const bucketKey = `${key}:${start}`;
      const count = await kv.incr(bucketKey);
      if (count === 1) await kv.expire(bucketKey, Math.ceil(windowMs / 1000) + 1);
      return { count, resetInMs: start + windowMs - nowMs };
    }),
  );
}

export interface RateLimiterOptions {
  kv?: KvCounterClient | null;
  memory?: MemoryRateStore;
  /** Prazo do KV; passou, decide pela memória. */
  kvTimeoutMs?: number;
  /** Depois de uma falha do KV, fica só na memória por este tempo (não martela um KV caído). */
  kvCooldownMs?: number;
  now?: () => number;
  onKvError?: (err: unknown) => void;
}

export interface RateLimiter {
  check(subjects: Array<{ key: string; windows: readonly RateWindow[] }>): Promise<RateLimitDecision>;
}

function decide(windows: readonly RateWindow[], counts: RateCount[], source: RateLimitDecision['source']): RateLimitDecision {
  let retryMs = 0;
  windows.forEach((w, i) => {
    const c = counts[i]!;
    if (c.count > w.max) retryMs = Math.max(retryMs, c.resetInMs || w.windowSec * 1000);
  });
  return retryMs > 0
    ? { allowed: false, retryAfterSec: Math.max(1, Math.ceil(retryMs / 1000)), source }
    : { allowed: true, retryAfterSec: 0, source };
}

/**
 * Rate limit em duas camadas: memória da instância (todas as janelas) e KV global (janelas `global`).
 * KV fora do ar, lento ou sem configuração nunca derruba a função: vale a memória.
 */
export function createRateLimiter(options: RateLimiterOptions = {}): RateLimiter {
  const memory = options.memory ?? new MemoryRateStore();
  const now = options.now ?? Date.now;
  const kvTimeoutMs = options.kvTimeoutMs ?? 400;
  const kvCooldownMs = options.kvCooldownMs ?? 30_000;
  let kvDownUntil = 0;

  return {
    async check(subjects) {
      const nowMs = now();
      const windows = subjects.flatMap((s) => s.windows);
      const hits: RateHit[] = subjects.flatMap((s) =>
        s.windows.map((w) => ({ key: `rl:${s.key}:${w.windowSec}`, windowMs: w.windowSec * 1000 })),
      );
      if (hits.length === 0) return { allowed: true, retryAfterSec: 0, source: 'memory' };

      const local = decide(windows, memory.hit(hits, nowMs), 'memory');
      if (!local.allowed) return local;

      const kv = options.kv;
      const globalIdx = windows.flatMap((w, i) => (w.global ? [i] : []));
      if (!kv || globalIdx.length === 0 || nowMs < kvDownUntil) return local;
      try {
        const counts = await withTimeout(
          kvHit(kv, globalIdx.map((i) => hits[i]!), nowMs),
          kvTimeoutMs,
          'rate limit KV',
        );
        return decide(globalIdx.map((i) => windows[i]!), counts, 'kv');
      } catch (err) {
        kvDownUntil = nowMs + kvCooldownMs;
        options.onKvError?.(err);
        return local;
      }
    },
  };
}
