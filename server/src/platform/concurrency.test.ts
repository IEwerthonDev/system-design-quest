import { afterEach, describe, expect, it, vi } from 'vitest';
import { BusyError, createConcurrencyGate, withGlobalSlot } from './concurrency';
import { createFakeKv } from './fake-kv.test-helper';

function deferred<T = void>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

afterEach(() => vi.useRealTimers());

describe('fila do juiz', () => {
  it('roda até maxConcurrent, enfileira o resto e recusa na hora quando a fila enche', async () => {
    const gate = createConcurrencyGate({ maxConcurrent: 1, maxQueue: 1, queueTimeoutMs: 1000 });
    const first = deferred();
    const running = gate.run(() => first.promise);
    const queued = gate.run(async () => 'second');
    await expect(gate.run(async () => 'third')).rejects.toBeInstanceOf(BusyError);
    expect(gate.active).toBe(1);
    expect(gate.queued).toBe(1);
    first.resolve();
    await running;
    await expect(queued).resolves.toBe('second');
    expect(gate.active).toBe(0);
  });

  it('quem espera demais na fila sai com BusyError e Retry-After', async () => {
    vi.useFakeTimers();
    const gate = createConcurrencyGate({ maxConcurrent: 1, maxQueue: 5, queueTimeoutMs: 2000, retryAfterSec: 7 });
    const hold = deferred();
    void gate.run(() => hold.promise);
    const waiting = gate.run(async () => 'late');
    const assertion = expect(waiting).rejects.toMatchObject({ name: 'BusyError', retryAfterSec: 7 });
    await vi.advanceTimersByTimeAsync(2000);
    await assertion;
    expect(gate.queued).toBe(0);
    hold.resolve();
  });

  it('erro no trabalho libera a vaga', async () => {
    const gate = createConcurrencyGate({ maxConcurrent: 1, maxQueue: 0, queueTimeoutMs: 10 });
    await expect(gate.run(async () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    await expect(gate.run(async () => 'ok')).resolves.toBe('ok');
  });
});

describe('vaga global no KV', () => {
  it('recusa além do máximo e devolve a vaga ao terminar', async () => {
    const kv = createFakeKv();
    const opts = { kv, key: 'slots:judge', max: 1, ttlSec: 90 };
    const hold = deferred();
    const first = withGlobalSlot(opts, () => hold.promise);
    await Promise.resolve();
    await expect(withGlobalSlot(opts, async () => 'x')).rejects.toBeInstanceOf(BusyError);
    hold.resolve();
    await first;
    await Promise.resolve();
    expect(kv.store.get('slots:judge')).toBe(0);
    expect(kv.ttl.get('slots:judge')).toBe(90);
  });

  it('KV fora do ar: roda o trabalho mesmo assim', async () => {
    const kv = createFakeKv();
    kv.failing = true;
    await expect(withGlobalSlot({ kv, key: 'k', max: 1, ttlSec: 90 }, async () => 'feito')).resolves.toBe('feito');
  });
});
