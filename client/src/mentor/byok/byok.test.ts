// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { ArchitectureGraph } from '@sdq/shared';
import { askOwnModel, parseMentorReply } from './own-model-mentor';
import { buildProviderRequest, complete, PROVIDERS, validateConfig, type ByokConfig } from './providers';
import { parseSealed, seal, unseal, WrongPassphrase } from './vault-crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const graph: ArchitectureGraph = {
  nodes: [
    { id: 'c', type: 'client_web', label: 'Client', replicas: 1, position: { x: 0, y: 0 } },
    { id: 'a', type: 'app_server', label: 'App', replicas: 1, position: { x: 1, y: 0 } },
  ],
  edges: [{ id: 'e', from: 'c', to: 'a', direction: 'forward' }],
  simulation: { running: true, speed: 1, traffic: 1, readRatio: 80 },
};

describe('key vault', () => {
  it('only ever builds requests to hosts allowed by the vault page CSP', () => {
    const html = readFileSync(fileURLToPath(new URL('../../../vault.html', import.meta.url)), 'utf8');
    const csp = /connect-src ([^;]+);/.exec(html)![1]!.split(/\s+/);
    for (const provider of PROVIDERS) {
      const url = new URL(buildProviderRequest({ provider: provider.id, model: 'm', apiKey: 'k', localPort: 11434 }, 'hi').url);
      const allowed = csp.some((source) => source === url.origin || (source === 'http://localhost:*' && url.hostname === 'localhost' && url.protocol === 'http:'));
      expect(allowed, `${provider.id} -> ${url.origin}`).toBe(true);
    }
    expect(html).toContain("default-src 'none'");
    expect(html).toContain("form-action 'none'");
  });

  it('never puts the key in a URL', () => {
    for (const provider of PROVIDERS) {
      expect(buildProviderRequest({ provider: provider.id, model: 'm', apiKey: 'SECRET-KEY', localPort: 1234 }, 'hi').url).not.toContain('SECRET-KEY');
    }
  });

  it('sends without cookies, referrer, cache or redirects', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 }));
    await complete({ provider: 'openai', model: 'm', apiKey: 'k' }, 'hi', fetchFn as unknown as typeof fetch);
    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error' });
  });

  it('validates the configuration before any request', () => {
    const base: ByokConfig = { provider: 'openai', model: 'm', apiKey: 'k' };
    expect(validateConfig(base)).toBeNull();
    expect(validateConfig({ ...base, apiKey: ' ' })).toBe('missing_key');
    expect(validateConfig({ ...base, model: '' })).toBe('missing_model');
    expect(validateConfig({ provider: 'local', model: 'm', apiKey: '', localPort: 70_000 })).toBe('invalid_port');
    expect(validateConfig({ provider: 'evil' as never, model: 'm', apiKey: 'k' })).toBe('unknown_provider');
  });

  it('encrypts with the passphrase and only the passphrase opens it', async () => {
    const sealed = await seal('sk-secret', 'correct horse battery', 100_000);
    const raw = JSON.stringify(sealed);
    expect(raw).not.toContain('sk-secret');
    expect(await unseal(parseSealed(raw)!, 'correct horse battery')).toBe('sk-secret');
    await expect(unseal(sealed, 'wrong passphrase')).rejects.toBeInstanceOf(WrongPassphrase);
  });

  it('uses a fresh salt and nonce every time and rejects tampering', async () => {
    const a = await seal('same', 'passphrase-123', 100_000);
    const b = await seal('same', 'passphrase-123', 100_000);
    expect(a.salt).not.toBe(b.salt);
    expect(a.ct).not.toBe(b.ct);
    const tampered = { ...a, ct: a.ct.slice(0, -4) + (a.ct.endsWith('AAA=') ? 'BBB=' : 'AAA=') };
    await expect(unseal(tampered, 'passphrase-123')).rejects.toBeInstanceOf(WrongPassphrase);
  });

  it('refuses malformed or weakened stored blobs', () => {
    expect(parseSealed('{"v":1,"iter":10,"salt":"AA==","iv":"AA==","ct":"AA=="}')).toBeNull();
    expect(parseSealed('not json')).toBeNull();
    expect(parseSealed(null)).toBeNull();
    expect(parseSealed('{"v":1,"iter":600000,"salt":"<x>","iv":"AA==","ct":"AA=="}')).toBeNull();
  });
});

describe('own-model mentor', () => {
  it('parses JSON replies, fenced or not, and falls back to plain text', () => {
    expect(parseMentorReply('```json\n{"title":"T","body":"B"}\n```', 'F')).toEqual({ title: 'T', body: 'B' });
    expect(parseMentorReply('ok {"body":"só corpo"} fim', 'F')).toEqual({ title: 'F', body: 'só corpo' });
    expect(parseMentorReply('texto livre', 'F')).toEqual({ title: 'F', body: 'texto livre' });
  });

  it('hands the vault a prompt with the design and the simulated numbers, never a key', async () => {
    const ask = vi.fn<(prompt: string) => Promise<string>>(async () => '{"title":"Gargalo","body":"O App..."}');
    const result = await askOwnModel({ action: 'bottlenecks', graph, locale: 'pt-BR' }, ask, 'Mentor');
    expect(result.title).toBe('Gargalo');
    const prompt = ask.mock.calls[0]![0];
    expect(prompt).toContain('utilizationPct');
    expect(prompt).toContain('"type":"app_server"');
  });

  it('surfaces the provider error', async () => {
    await expect(askOwnModel({ action: 'hint', graph }, async () => Promise.reject(new Error('invalid x-api-key')), 'Mentor')).rejects.toThrow('invalid x-api-key');
  });
});
