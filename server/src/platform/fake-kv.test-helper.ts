import type { KvCounterClient } from './kv';

export interface FakeKv extends KvCounterClient {
  store: Map<string, number>;
  ttl: Map<string, number>;
  commands: number;
  failing: boolean;
}

/** KV em memória que conta comandos, para checar o gasto do Upstash. */
export function createFakeKv(): FakeKv {
  const kv: FakeKv = {
    store: new Map(),
    ttl: new Map(),
    commands: 0,
    failing: false,
    async incr(key) {
      kv.commands += 1;
      if (kv.failing) throw new Error('KV down');
      const next = (kv.store.get(key) ?? 0) + 1;
      kv.store.set(key, next);
      return next;
    },
    async decr(key) {
      kv.commands += 1;
      if (kv.failing) throw new Error('KV down');
      const next = (kv.store.get(key) ?? 0) - 1;
      kv.store.set(key, next);
      return next;
    },
    async expire(key, seconds) {
      kv.commands += 1;
      if (kv.failing) throw new Error('KV down');
      kv.ttl.set(key, seconds);
      return 1;
    },
    async ping() {
      kv.commands += 1;
      if (kv.failing) throw new Error('KV down');
      return 'PONG';
    },
  };
  return kv;
}
