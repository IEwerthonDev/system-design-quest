import { describe, expect, it } from 'vitest';
import { createRateLimiter, MemoryRateStore } from './rate-limit';
import { createFakeKv } from './fake-kv.test-helper';

const T0 = 1_700_000_040_000;

describe('rate limit', () => {
  it('deixa passar até o limite e devolve Retry-After até o fim da janela depois disso', async () => {
    let now = T0;
    const limiter = createRateLimiter({ kv: null, now: () => now });
    const subject = [{ key: 'judge:ip:1.1.1.1', windows: [{ windowSec: 60, max: 3 }] }];
    for (let i = 0; i < 3; i += 1) expect((await limiter.check(subject)).allowed).toBe(true);
    now += 20_000;
    const denied = await limiter.check(subject);
    expect(denied).toMatchObject({ allowed: false, retryAfterSec: 40 });
    now += 40_000;
    expect((await limiter.check(subject)).allowed).toBe(true);
  });

  it('conta IPs separados', async () => {
    const limiter = createRateLimiter({ kv: null, now: () => T0 });
    const a = [{ key: 'x:ip:a', windows: [{ windowSec: 60, max: 1 }] }];
    const b = [{ key: 'x:ip:b', windows: [{ windowSec: 60, max: 1 }] }];
    expect((await limiter.check(a)).allowed).toBe(true);
    expect((await limiter.check(b)).allowed).toBe(true);
    expect((await limiter.check(a)).allowed).toBe(false);
  });

  it('janela global é compartilhada entre instâncias via KV', async () => {
    const kv = createFakeKv();
    const instanceA = createRateLimiter({ kv, now: () => T0 });
    const instanceB = createRateLimiter({ kv, now: () => T0 });
    const subject = [{ key: 'judge:ip:9', windows: [{ windowSec: 3600, max: 2, global: true }] }];
    expect((await instanceA.check(subject)).allowed).toBe(true);
    expect((await instanceB.check(subject)).allowed).toBe(true);
    const third = await instanceB.check(subject);
    expect(third).toMatchObject({ allowed: false, source: 'kv' });
  });

  it('gasta no máximo 1 INCR por janela global por requisição (+1 EXPIRE quando o balde nasce)', async () => {
    const kv = createFakeKv();
    const limiter = createRateLimiter({ kv, now: () => T0 });
    const subject = [{ key: 's', windows: [{ windowSec: 60, max: 100 }, { windowSec: 3600, max: 100, global: true }] }];
    await limiter.check(subject);
    expect(kv.commands).toBe(2);
    for (let i = 0; i < 9; i += 1) await limiter.check(subject);
    expect(kv.commands).toBe(11);
  });

  it('janela só local não toca no KV', async () => {
    const kv = createFakeKv();
    const limiter = createRateLimiter({ kv, now: () => T0 });
    await limiter.check([{ key: 'r', windows: [{ windowSec: 60, max: 10 }] }]);
    expect(kv.commands).toBe(0);
  });

  it('KV fora do ar: não lança, cai para a memória da instância e para de chamar o KV por um tempo', async () => {
    const kv = createFakeKv();
    kv.failing = true;
    let now = T0;
    const errors: unknown[] = [];
    const limiter = createRateLimiter({ kv, now: () => now, kvCooldownMs: 30_000, onKvError: (e) => errors.push(e) });
    const subject = [{ key: 'm', windows: [{ windowSec: 60, max: 2, global: true }] }];
    expect(await limiter.check(subject)).toMatchObject({ allowed: true, source: 'memory' });
    expect(await limiter.check(subject)).toMatchObject({ allowed: true, source: 'memory' });
    expect(await limiter.check(subject)).toMatchObject({ allowed: false, source: 'memory' });
    expect(kv.commands).toBe(1);
    expect(errors).toHaveLength(1);
    now += 61_000;
    kv.failing = false;
    expect(await limiter.check(subject)).toMatchObject({ allowed: true, source: 'kv' });
  });

  it('KV lento além do prazo conta como fora do ar', async () => {
    const kv = createFakeKv();
    kv.incr = () => new Promise<number>(() => undefined);
    const limiter = createRateLimiter({ kv, now: () => T0, kvTimeoutMs: 5 });
    const decision = await limiter.check([{ key: 'slow', windows: [{ windowSec: 60, max: 5, global: true }] }]);
    expect(decision).toMatchObject({ allowed: true, source: 'memory' });
  });

  it('memória não cresce sem limite sob chuva de IPs', () => {
    const store = new MemoryRateStore();
    for (let i = 0; i < 25_000; i += 1) store.hit([{ key: `ip:${i}`, windowMs: 60_000 }], T0);
    expect(store.size).toBeLessThanOrEqual(10_001);
  });
});
