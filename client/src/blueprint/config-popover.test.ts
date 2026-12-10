import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { defaultConfigForType, type ComponentNode } from '@sdq/shared';
import { setLocale } from '../i18n/locale';
import { createConfigEditor, mountConfigPopover } from './config-popover';

describe('config popover access roles', () => {
  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    setLocale('en');
  });

  afterEach(() => {
    host.remove();
  });

  it('opens sql_db and reports accessPattern read via onConfigChange', () => {
    const onConfigChange = vi.fn();
    const popover = mountConfigPopover(host, {
      onClose: () => undefined,
      onNotesChange: () => undefined,
      onConfigChange,
    });

    const sqlConfig = defaultConfigForType('sql_db');
    expect(sqlConfig?.kind).toBe('sql_db');

    const node: ComponentNode = {
      id: 'db-1',
      type: 'sql_db',
      label: 'SQL Database',
      replicas: 1,
      position: { x: 0, y: 0 },
      config: sqlConfig,
    };

    popover.open(node, new DOMRect(20, 20, 40, 40));
    expect(popover.root.hidden).toBe(false);

    const access = popover.root.querySelector(
      '[data-testid="config-access-pattern"]',
    ) as HTMLSelectElement;
    const topology = popover.root.querySelector(
      '[data-testid="config-topology-role"]',
    ) as HTMLSelectElement;
    expect(access).toBeTruthy();
    expect(topology).toBeTruthy();
    expect(access.value).toBe('read_write');
    expect(topology.value).toBe('primary');

    access.value = 'read';
    access.dispatchEvent(new Event('change', { bubbles: true }));

    expect(onConfigChange).toHaveBeenCalledWith(
      'db-1',
      expect.objectContaining({
        kind: 'sql_db',
        accessPattern: 'read',
        topologyRole: 'primary',
      }),
    );

    popover.destroy();
  });

  it('Outbox Relay: escolhe log ou polling e o intervalo, em PT e EN', () => {
    for (const [locale, mode, polling] of [['en', 'Read mode', 'Polling the outbox table'], ['pt-BR', 'Modo de leitura', 'Polling da tabela de saída']] as const) {
      setLocale(locale);
      const onConfigChange = vi.fn();
      const popover = mountConfigPopover(host, { onClose: () => undefined, onNotesChange: () => undefined, onConfigChange });
      const node: ComponentNode = { id: 'relay', type: 'outbox_relay', label: 'Outbox Relay (CDC)', replicas: 1, position: { x: 0, y: 0 }, config: defaultConfigForType('outbox_relay') };
      popover.open(node, new DOMRect(20, 20, 40, 40));
      const select = popover.root.querySelector('[data-testid="config-outbox-mode"]') as HTMLSelectElement;
      expect(select.value).toBe('log_tailing');
      expect(popover.root.textContent).toContain(mode);
      expect([...select.options].map((o) => o.textContent)).toContain(polling);
      select.value = 'polling';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      expect(onConfigChange).toHaveBeenLastCalledWith('relay', { kind: 'outbox', mode: 'polling', pollIntervalMs: 500 });
      const poll = popover.root.querySelector('[data-testid="config-outbox-poll"]') as HTMLSelectElement;
      poll.value = '2000';
      poll.dispatchEvent(new Event('change', { bubbles: true }));
      expect(onConfigChange).toHaveBeenLastCalledWith('relay', { kind: 'outbox', mode: 'polling', pollIntervalMs: 2000 });
      popover.root.remove();
    }
  });

  it('shows only access + topology for nosql_db in basic view', () => {
    const popover = mountConfigPopover(host, {
      onClose: () => undefined,
      onNotesChange: () => undefined,
      onConfigChange: () => undefined,
    });

    const nosqlConfig = defaultConfigForType('nosql_db');
    const node: ComponentNode = {
      id: 'nosql-1',
      type: 'nosql_db',
      label: 'NoSQL Database',
      replicas: 1,
      position: { x: 0, y: 0 },
      config: nosqlConfig,
    };

    popover.open(node, new DOMRect(20, 20, 40, 40));
    expect(popover.root.querySelector('[data-testid="config-access-pattern"]')).toBeTruthy();
    expect(popover.root.querySelector('[data-testid="config-topology-role"]')).toBeTruthy();
    const advanced = popover.root.querySelector('[data-testid="config-advanced"]');
    expect(advanced?.hasAttribute('hidden')).toBe(true);
    expect(advanced?.querySelector('[data-testid="config-shard-count"]')).toBeTruthy();
    expect(popover.root.querySelector('[data-testid="config-notes"]')).toBeTruthy();
    popover.destroy();
  });
});

describe('config popover basic vs advanced', () => {
  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    setLocale('en');
  });

  afterEach(() => {
    host.remove();
  });

  it('opens cache and shows hit rate in basic view', () => {
    const popover = mountConfigPopover(host, {
      onClose: () => undefined,
      onNotesChange: () => undefined,
      onConfigChange: () => undefined,
    });

    const cacheConfig = defaultConfigForType('cache_redis');
    const node: ComponentNode = {
      id: 'cache-1',
      type: 'cache_redis',
      label: 'Cache',
      replicas: 1,
      position: { x: 0, y: 0 },
      config: cacheConfig,
    };

    popover.open(node, new DOMRect(20, 20, 40, 40));
    expect(popover.root.querySelector('[data-testid="config-hit-rate"]')).toBeTruthy();
    const advanced = popover.root.querySelector('[data-testid="config-advanced"]');
    expect(advanced?.hasAttribute('hidden')).toBe(true);
    expect(advanced?.querySelector('[data-testid="config-cache-eviction"]')).toBeTruthy();
    popover.destroy();
  });

  it('toggle advanced shows cache eviction field', () => {
    const popover = mountConfigPopover(host, {
      onClose: () => undefined,
      onNotesChange: () => undefined,
      onConfigChange: () => undefined,
    });

    const cacheConfig = defaultConfigForType('cache_redis');
    const node: ComponentNode = {
      id: 'cache-1',
      type: 'cache_redis',
      label: 'Cache',
      replicas: 1,
      position: { x: 0, y: 0 },
      config: cacheConfig,
    };

    popover.open(node, new DOMRect(20, 20, 40, 40));
    const toggle = popover.root.querySelector(
      '[data-testid="config-advanced-toggle"]',
    ) as HTMLButtonElement;
    expect(toggle).toBeTruthy();

    toggle.click();
    const advanced = popover.root.querySelector('[data-testid="config-advanced"]');
    expect(advanced?.hasAttribute('hidden')).toBe(false);
    expect(popover.root.querySelector('[data-testid="config-cache-eviction"]')).toBeTruthy();
    popover.destroy();
  });

  it('rate_limiter shows limitPerSec in basic view', () => {
    const popover = mountConfigPopover(host, {
      onClose: () => undefined,
      onNotesChange: () => undefined,
      onConfigChange: () => undefined,
    });

    const rlConfig = defaultConfigForType('rate_limiter');
    const node: ComponentNode = {
      id: 'rl-1',
      type: 'rate_limiter',
      label: 'Rate Limiter',
      replicas: 1,
      position: { x: 0, y: 0 },
      config: rlConfig,
    };

    popover.open(node, new DOMRect(20, 20, 40, 40));
    const limit = popover.root.querySelector(
      '[data-testid="config-rate-limit"]',
    ) as HTMLInputElement;
    expect(limit).toBeTruthy();
    expect(limit.value).toBe('100');
    popover.destroy();
  });

  it('patching the cache TTL preserves eviction and memory, and rewrites the derived hit rate', () => {
    const onConfigChange = vi.fn();
    const popover = mountConfigPopover(host, {
      onClose: () => undefined,
      onNotesChange: () => undefined,
      onConfigChange,
    });

    const node: ComponentNode = {
      id: 'cache-1',
      type: 'cache_redis',
      label: 'Cache',
      replicas: 1,
      position: { x: 0, y: 0 },
      config: {
        kind: 'cache',
        hitRate: 90,
        eviction: 'lfu',
        maxMemoryGb: 16,
      },
    };

    popover.open(node, new DOMRect(20, 20, 40, 40));
    const slider = popover.root.querySelector(
      '[data-testid="config-cache-ttl"]',
    ) as HTMLInputElement;
    slider.value = '30';
    slider.dispatchEvent(new Event('input', { bubbles: true }));

    expect(onConfigChange).toHaveBeenCalledWith('cache-1', {
      kind: 'cache',
      hitRate: 45,
      eviction: 'lfu',
      maxMemoryGb: 16,
      ttlSeconds: 30,
    });
    popover.destroy();
  });
});

describe('API Gateway circuit breaker (AD-139)', () => {
  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
  });

  afterEach(() => {
    host.remove();
  });

  it.each(['en', 'pt-BR'] as const)('starts off for a gateway without the flag and turning it on saves circuitBreaker true (%s)', (locale) => {
    setLocale(locale);
    const onConfigChange = vi.fn();
    const popover = mountConfigPopover(host, { onClose: () => undefined, onNotesChange: () => undefined, onConfigChange });
    const node: ComponentNode = { id: 'gw-1', type: 'api_gateway', label: 'API Gateway', replicas: 1, position: { x: 0, y: 0 }, config: defaultConfigForType('api_gateway') };
    popover.open(node, new DOMRect(20, 20, 40, 40));
    const box = popover.root.querySelector('[data-testid="config-api-circuit-breaker"]') as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(box.parentElement?.textContent).toContain('Circuit breaker');
    expect(popover.root.querySelector('[data-testid="config-api-circuit-breaker-hint"]')?.textContent).toMatch(locale === 'en' ? /at most 1 retry/ : /no máximo 1 retry/);
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    expect(onConfigChange).toHaveBeenLastCalledWith('gw-1', expect.objectContaining({ kind: 'api_gateway', circuitBreaker: true, retryMax: 1 }));
    popover.destroy();
  });
});

describe('Idempotência no App Server, no serviço e no Worker (AD-142)', () => {
  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
  });

  afterEach(() => {
    host.remove();
  });

  const cases = [
    ['app_server', 'compute'],
    ['microservice', 'compute'],
    ['worker', 'worker'],
  ] as const;

  for (const locale of ['en', 'pt-BR'] as const) {
    it.each(cases)(`starts off and turning it on saves idempotency true, with the saved-response hint (%s, ${locale})`, (type, prefix) => {
      setLocale(locale);
      const onConfigChange = vi.fn();
      const popover = mountConfigPopover(host, { onClose: () => undefined, onNotesChange: () => undefined, onConfigChange });
      const node: ComponentNode = { id: 'n-1', type, label: type, replicas: 1, position: { x: 0, y: 0 }, config: defaultConfigForType(type) };
      popover.open(node, new DOMRect(20, 20, 40, 40));
      const box = popover.root.querySelector(`[data-testid="config-${prefix}-idempotency"]`) as HTMLInputElement;
      expect(box.checked).toBe(false);
      expect(box.disabled).toBe(false);
      expect(box.parentElement?.textContent).toMatch(locale === 'en' ? /Idempotency \(Idempotency-Key\)/ : /Idempotência \(Idempotency-Key\)/);
      expect(popover.root.querySelector(`[data-testid="config-${prefix}-idempotency-hint"]`)?.textContent).toMatch(locale === 'en' ? /same key returns the saved response/ : /mesma chave devolve a resposta salva/);
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
      expect(onConfigChange).toHaveBeenLastCalledWith('n-1', expect.objectContaining({ kind: prefix, idempotency: true }));
      popover.destroy();
    });
  }

  it('in the Ultimatum the Inspector shows the switch disabled, with the hint that it does nothing there', () => {
    setLocale('pt-BR');
    const node: ComponentNode = { id: 'w', type: 'worker', label: 'Worker', replicas: 1, position: { x: 0, y: 0 }, config: { kind: 'worker', concurrency: 4, dlq: true, idempotency: true } };
    const editor = createConfigEditor(node, { onConfigChange: () => undefined, onNotesChange: () => undefined, ultimatumOptionsInert: true });
    const box = editor.querySelector('[data-testid="config-worker-idempotency"]') as HTMLInputElement;
    expect(box.checked).toBe(true);
    expect(box.disabled).toBe(true);
    expect(editor.querySelector('[data-testid="config-worker-idempotency-hint"]')?.textContent).toMatch(/Ultimato/);
  });
});
