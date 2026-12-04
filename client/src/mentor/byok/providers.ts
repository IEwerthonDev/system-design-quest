export type ProviderId = 'anthropic' | 'openai' | 'gemini' | 'openai_compatible';

export interface ByokConfig {
  provider: ProviderId;
  model: string;
  apiKey: string;
  baseUrl?: string;
}

export interface ProviderMeta {
  id: ProviderId;
  label: string;
  defaultModel: string;
  modelHint: string;
  keyHint: string;
  needsBaseUrl: boolean;
}

export const PROVIDERS: readonly ProviderMeta[] = [
  { id: 'anthropic', label: 'Anthropic (Claude)', defaultModel: 'claude-sonnet-5-5', modelHint: 'claude-sonnet-5-5', keyHint: 'sk-ant-…', needsBaseUrl: false },
  { id: 'openai', label: 'OpenAI', defaultModel: '', modelHint: 'nome do modelo na sua conta', keyHint: 'sk-…', needsBaseUrl: false },
  { id: 'gemini', label: 'Google Gemini', defaultModel: '', modelHint: 'nome do modelo no AI Studio', keyHint: 'AIza…', needsBaseUrl: false },
  { id: 'openai_compatible', label: 'Compatível com OpenAI (OpenRouter, Groq, Ollama…)', defaultModel: '', modelHint: 'ex.: o id do modelo no provedor', keyHint: 'chave do provedor', needsBaseUrl: true },
] as const;

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

interface ProviderRequest {
  url: string;
  headers: Record<string, string>;
  body: unknown;
  extract: (json: unknown) => string | undefined;
}

const MAX_OUTPUT_TOKENS = 1_200;

function trimSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function at(json: unknown, path: (string | number)[]): unknown {
  let cur: unknown = json;
  for (const key of path) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string | number, unknown>)[key];
  }
  return cur;
}

export function buildProviderRequest(config: ByokConfig, prompt: string): ProviderRequest {
  switch (config.provider) {
    case 'anthropic':
      return {
        url: 'https://api.anthropic.com/v1/messages',
        headers: {
          'content-type': 'application/json',
          'x-api-key': config.apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: { model: config.model, max_tokens: MAX_OUTPUT_TOKENS, messages: [{ role: 'user', content: prompt }] },
        extract: (json) => {
          const blocks = at(json, ['content']);
          if (!Array.isArray(blocks)) return undefined;
          return blocks
            .filter((b): b is { type: string; text: string } => typeof b?.text === 'string')
            .map((b) => b.text)
            .join('\n');
        },
      };
    case 'gemini':
      return {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': config.apiKey },
        body: { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS } },
        extract: (json) => {
          const text = at(json, ['candidates', 0, 'content', 'parts', 0, 'text']);
          return typeof text === 'string' ? text : undefined;
        },
      };
    case 'openai':
    case 'openai_compatible': {
      const base = config.provider === 'openai' ? 'https://api.openai.com/v1' : trimSlash(config.baseUrl ?? '');
      return {
        url: `${base}/chat/completions`,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${config.apiKey}` },
        body: { model: config.model, messages: [{ role: 'user', content: prompt }], max_completion_tokens: MAX_OUTPUT_TOKENS },
        extract: (json) => {
          const text = at(json, ['choices', 0, 'message', 'content']);
          return typeof text === 'string' ? text : undefined;
        },
      };
    }
  }
}

export function validateConfig(config: ByokConfig): string | null {
  if (!config.apiKey.trim()) return 'missing_key';
  if (!config.model.trim()) return 'missing_model';
  if (config.provider === 'openai_compatible') {
    try {
      const url = new URL(config.baseUrl ?? '');
      const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
      if (url.protocol !== 'https:' && !local) return 'insecure_base_url';
    } catch {
      return 'invalid_base_url';
    }
  }
  return null;
}

export async function complete(
  config: ByokConfig,
  prompt: string,
  fetchFn: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<string> {
  const req = buildProviderRequest(config, prompt);
  const response = await fetchFn(req.url, {
    method: 'POST',
    headers: req.headers,
    body: JSON.stringify(req.body),
    signal,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = at(json, ['error', 'message']);
    throw new ProviderError(typeof message === 'string' ? message : `HTTP ${response.status}`, response.status);
  }
  const text = req.extract(json);
  if (!text) throw new ProviderError('Empty response from provider', response.status);
  return text;
}
