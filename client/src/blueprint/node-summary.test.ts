import { afterEach, describe, expect, it } from 'vitest';
import type { ComponentNode } from '@sdq/shared';
import { setLocale } from '../i18n/locale';
import { configRows } from './node-summary';

const node = (type: ComponentNode['type'], config: ComponentNode['config']): ComponentNode => ({ id: 'n', type, label: type, replicas: 1, position: { x: 0, y: 0 }, config });

describe('resumo da peça mostra a Idempotência (AD-142)', () => {
  afterEach(() => setLocale('pt-BR'));

  it.each([
    ['pt-BR', 'Idempotência (Idempotency-Key)'],
    ['en', 'Idempotency (Idempotency-Key)'],
  ] as const)('serviço e worker têm a linha, ligada só com true (%s)', (locale, label) => {
    setLocale(locale);
    const on = configRows(node('microservice', { kind: 'compute', stateless: true, maxRpsPerReplica: 2500, idempotency: true })).find((r) => r.label === label);
    const off = configRows(node('app_server', { kind: 'compute', stateless: true, maxRpsPerReplica: 2000 })).find((r) => r.label === label);
    const worker = configRows(node('worker', { kind: 'worker', concurrency: 4, dlq: true, idempotency: true })).find((r) => r.label === label);
    expect(on?.value).not.toBe(off?.value);
    expect(worker?.value).toBe(on?.value);
    expect(off).toBeDefined();
  });
});
