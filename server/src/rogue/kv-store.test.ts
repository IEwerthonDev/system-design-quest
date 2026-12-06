import { describe, expect, it } from 'vitest';
import { KvRogueStore, type RogueKvClient } from './kv-store';

function fakeKv() {
  const data = new Map<string, unknown>();
  const ttl = new Map<string, number>();
  const kv: RogueKvClient = {
    async get<T>(key: string) {
      return (data.get(key) as T) ?? null;
    },
    async set(key, value, opts) {
      if (opts?.nx && data.has(key)) return null;
      data.set(key, value);
      if (opts?.ex) ttl.set(key, opts.ex);
      return 'OK';
    },
    async incr(key) {
      const v = ((data.get(key) as number) ?? 0) + 1;
      data.set(key, v);
      return v;
    },
    async expire(key, seconds) {
      ttl.set(key, seconds);
      return 1;
    },
  };
  return { kv, data, ttl };
}

describe('KvRogueStore', () => {
  it('claims the first daily attempt once, with a TTL', async () => {
    const { kv, ttl } = fakeKv();
    const store = new KvRogueStore(kv);
    expect(await store.claimFirst('2026-12-05', 'u1', 100)).toBe(true);
    expect(await store.claimFirst('2026-12-05', 'u1', 100)).toBe(false);
    expect(ttl.get('rogue:first:2026-12-05:u1')).toBe(100);
  });

  it('stores boards with a TTL and sets the counter TTL on creation only', async () => {
    const { kv, ttl } = fakeKv();
    const store = new KvRogueStore(kv);
    await store.putBoard('rogue:daily:x', [], 30);
    expect(ttl.get('rogue:daily:x')).toBe(30);
    expect(await store.getBoard('rogue:daily:x')).toEqual([]);
    expect(await store.getBoard('missing')).toEqual([]);
    expect(await store.incr('c', 60)).toBe(1);
    ttl.set('c', 5);
    expect(await store.incr('c', 60)).toBe(2);
    expect(ttl.get('c')).toBe(5);
  });
});
