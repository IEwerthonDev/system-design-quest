import { describe, expect, it, vi } from 'vitest';
import type { ArchitectureGraph } from '@sdq/shared';
import { createKeyVault } from './key-vault';
import { askOwnModel, parseMentorReply } from './own-model-mentor';
import { buildProviderRequest, validateConfig, type ByokConfig } from './providers';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, v),
  };
}

const graph: ArchitectureGraph = {
  nodes: [
    { id: 'c', type: 'client_web', label: 'Client', replicas: 1, position: { x: 0, y: 0 } },
    { id: 'a', type: 'app_server', label: 'App', replicas: 1, position: { x: 1, y: 0 } },
  ],
  edges: [{ id: 'e', from: 'c', to: 'a', direction: 'forward' }],
  simulation: { running: true, speed: 1, traffic: 1, readRatio: 80 },
};

describe('own-model mentor (BYOK)', () => {
  it('builds a direct browser request for each provider without our server in the middle', () => {
    const anthropic = buildProviderRequest({ provider: 'anthropic', model: 'm', apiKey: 'k' }, 'hi');
    expect(anthropic.url).toBe('https://api.anthropic.com/v1/messages');
    expect(anthropic.headers['x-api-key']).toBe('k');
    expect(anthropic.headers['anthropic-dangerous-direct-browser-access']).toBe('true');

    const openai = buildProviderRequest({ provider: 'openai', model: 'm', apiKey: 'k' }, 'hi');
    expect(openai.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(openai.headers.authorization).toBe('Bearer k');

    const gemini = buildProviderRequest({ provider: 'gemini', model: 'g-1', apiKey: 'k' }, 'hi');
    expect(gemini.url).toContain('/models/g-1:generateContent');
    expect(gemini.url).not.toContain('k');

    const compat = buildProviderRequest({ provider: 'openai_compatible', model: 'm', apiKey: 'k', baseUrl: 'https://openrouter.ai/api/v1/' }, 'hi');
    expect(compat.url).toBe('https://openrouter.ai/api/v1/chat/completions');
  });

  it('refuses plain-http base URLs except localhost', () => {
    const base: ByokConfig = { provider: 'openai_compatible', model: 'm', apiKey: 'k' };
    expect(validateConfig({ ...base, baseUrl: 'http://evil.example/v1' })).toBe('insecure_base_url');
    expect(validateConfig({ ...base, baseUrl: 'http://localhost:11434/v1' })).toBeNull();
    expect(validateConfig({ ...base, apiKey: ' ', baseUrl: 'https://x.dev' })).toBe('missing_key');
  });

  it('parses JSON replies, fenced or not, and falls back to plain text', () => {
    expect(parseMentorReply('```json\n{"title":"T","body":"B"}\n```', 'F')).toEqual({ title: 'T', body: 'B' });
    expect(parseMentorReply('ok {"body":"só corpo"} fim', 'F')).toEqual({ title: 'F', body: 'só corpo' });
    expect(parseMentorReply('texto livre', 'F')).toEqual({ title: 'F', body: 'texto livre' });
  });

  it('sends the design, findings and simulated numbers to the player-chosen model', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ content: [{ type: 'text', text: '{"title":"Gargalo","body":"O App..."}' }] }), { status: 200 }));
    const result = await askOwnModel({ action: 'bottlenecks', graph, locale: 'pt-BR' }, { provider: 'anthropic', model: 'm', apiKey: 'k' }, 'Mentor', fetchFn as unknown as typeof fetch);
    expect(result.title).toBe('Gargalo');
    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    const prompt = JSON.parse(init.body as string).messages[0].content as string;
    expect(prompt).toContain('utilizationPct');
    expect(prompt).toContain('"type":"app_server"');
    expect(init.credentials).toBe('omit');
  });

  it('surfaces provider errors with their message', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ error: { message: 'invalid x-api-key' } }), { status: 401 }));
    await expect(askOwnModel({ action: 'hint', graph }, { provider: 'anthropic', model: 'm', apiKey: 'bad' }, 'Mentor', fetchFn as unknown as typeof fetch)).rejects.toThrow('invalid x-api-key');
  });

  it('keeps the key in session storage unless the player asks to remember it', async () => {
    const session = memoryStorage();
    const persistent = memoryStorage();
    const vault = createKeyVault(session, persistent);
    const config: ByokConfig = { provider: 'openai', model: 'm', apiKey: 'sk-test' };
    await vault.save(config, false);
    expect(await vault.load()).toEqual(config);
    expect(persistent.length).toBe(0);
    await vault.clear();
    expect(await vault.load()).toBeNull();
  });
});
