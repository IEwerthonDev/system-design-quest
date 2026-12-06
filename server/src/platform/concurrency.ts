import type { KvCounterClient } from './kv';
import { withTimeout } from './timeout';

export class BusyError extends Error {
  constructor(readonly retryAfterSec: number) {
    super('Too many concurrent requests');
    this.name = 'BusyError';
  }
}

export interface ConcurrencyGateOptions {
  /** Quantas execuções ao mesmo tempo nesta instância. */
  maxConcurrent: number;
  /** Quantas podem esperar na fila desta instância; além disso, `BusyError` na hora. */
  maxQueue: number;
  /** Quanto tempo uma requisição espera na fila antes de desistir. */
  queueTimeoutMs: number;
  retryAfterSec?: number;
}

export interface ConcurrencyGate {
  run<T>(work: () => Promise<T>): Promise<T>;
  readonly active: number;
  readonly queued: number;
}

/** Semáforo com fila curta e prazo: segura o pico numa instância sem acumular espera infinita. */
export function createConcurrencyGate(options: ConcurrencyGateOptions): ConcurrencyGate {
  const retryAfterSec = options.retryAfterSec ?? 10;
  let active = 0;
  const waiters: Array<{ wake: () => void; timer: ReturnType<typeof setTimeout> }> = [];

  const release = (): void => {
    const next = waiters.shift();
    if (next) {
      clearTimeout(next.timer);
      next.wake();
      return;
    }
    active -= 1;
  };

  const acquire = (): Promise<void> => {
    if (active < options.maxConcurrent) {
      active += 1;
      return Promise.resolve();
    }
    if (waiters.length >= options.maxQueue) return Promise.reject(new BusyError(retryAfterSec));
    return new Promise<void>((resolve, reject) => {
      const waiter = {
        wake: resolve,
        timer: setTimeout(() => {
          const i = waiters.indexOf(waiter);
          if (i >= 0) waiters.splice(i, 1);
          reject(new BusyError(retryAfterSec));
        }, options.queueTimeoutMs),
      };
      waiters.push(waiter);
    });
  };

  return {
    async run(work) {
      await acquire();
      try {
        return await work();
      } finally {
        release();
      }
    },
    get active() {
      return active;
    },
    get queued() {
      return waiters.length;
    },
  };
}

export interface GlobalSlotsOptions {
  kv: KvCounterClient | null;
  key: string;
  max: number;
  /** A chave expira sozinha: vaga presa por instância que morreu some depois disso. */
  ttlSec: number;
  timeoutMs?: number;
  retryAfterSec?: number;
  onKvError?: (err: unknown) => void;
}

/**
 * Limite global de concorrência no KV (INCR + DECR, 2 comandos por uso). KV fora do ar: segue só
 * com o limite da instância, em vez de recusar todo mundo.
 */
export async function withGlobalSlot<T>(options: GlobalSlotsOptions, work: () => Promise<T>): Promise<T> {
  const { kv, key } = options;
  if (!kv) return work();
  const timeoutMs = options.timeoutMs ?? 400;
  let acquired = false;
  try {
    const count = await withTimeout(kv.incr(key), timeoutMs, 'slot KV');
    if (count <= 1) void kv.expire(key, options.ttlSec).catch((err: unknown) => options.onKvError?.(err));
    if (count > options.max) {
      void kv.decr(key).catch((err: unknown) => options.onKvError?.(err));
      throw new BusyError(options.retryAfterSec ?? 10);
    }
    acquired = true;
  } catch (err) {
    if (err instanceof BusyError) throw err;
    options.onKvError?.(err);
  }
  try {
    return await work();
  } finally {
    if (acquired) void kv.decr(key).catch((err: unknown) => options.onKvError?.(err));
  }
}
