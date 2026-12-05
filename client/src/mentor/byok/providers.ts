export type ProviderId = 'anthropic' | 'openai' | 'gemini' | 'openrouter' | 'groq' | 'mistral' | 'deepseek' | 'local';

export interface ByokConfig {
  provider: ProviderId;
  model: string;
  apiKey: string;
  /** Only for `local`: port of an OpenAI-compatible server on this machine (Ollama, LM Studio). */
  localPort?: number;
}

export interface ProviderMeta {
  id: ProviderId;
  label: string;
  defaultModel: string;
  keyHint: string;
  needsKey: boolean;
  /** Short help shown under the Model field (where to find model names). */
  modelHint?: string;
}

export const PROVIDERS: readonly ProviderMeta[] = [
  { id: 'anthropic', label: 'Anthropic (Claude)', defaultModel: 'claude-sonnet-5-5', keyHint: 'sk-ant-…', needsKey: true },
  { id: 'openai', label: 'OpenAI', defaultModel: 'gpt-4.1-mini', keyHint: 'sk-…', needsKey: true, modelHint: 'platform.openai.com/docs/models' },
  { id: 'gemini', label: 'Google Gemini', defaultModel: 'gemini-2.5-flash', keyHint: 'AIza…', needsKey: true, modelHint: 'ai.google.dev/gemini-api/docs/models' },
  { id: 'openrouter', label: 'OpenRouter', defaultModel: 'openrouter/free', keyHint: 'sk-or-…', needsKey: true, modelHint: 'openrouter.ai/models' },
  { id: 'groq', label: 'Groq', defaultModel: 'llama-3.3-70b-versatile', keyHint: 'gsk_…', needsKey: true, modelHint: 'console.groq.com/docs/models' },
  { id: 'mistral', label: 'Mistral', defaultModel: 'mistral-small-latest', keyHint: '', needsKey: true, modelHint: 'docs.mistral.ai/getting-started/models' },
  { id: 'deepseek', label: 'DeepSeek', defaultModel: 'deepseek-chat', keyHint: 'sk-…', needsKey: true, modelHint: 'api-docs.deepseek.com' },
  { id: 'local', label: 'Local (Ollama, LM Studio)', defaultModel: 'llama3.2', keyHint: '', needsKey: false, modelHint: 'ollama list' },
] as const;

/**
 * Every host the vault may talk to. The same list is enforced by the vault page's
 * Content-Security-Policy, so a key cannot be sent anywhere else even by injected code.
 */
const CHAT_COMPLETIONS_BASE: Partial<Record<ProviderId, string>> = {
  openai: 'https://api.openai.com/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  groq: 'https://api.groq.com/openai/v1',
  mistral: 'https://api.mistral.ai/v1',
  deepseek: 'https://api.deepseek.com/v1',
};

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

function at(json: unknown, path: (string | number)[]): unknown {
  let cur: unknown = json;
  for (const key of path) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string | number, unknown>)[key];
  }
  return cur;
}

export type ConfigProblem = 'missing_key' | 'missing_model' | 'invalid_port' | 'unknown_provider';

export function validateConfig(config: ByokConfig): ConfigProblem | null {
  const meta = PROVIDERS.find((p) => p.id === config.provider);
  if (!meta) return 'unknown_provider';
  if (meta.needsKey && !config.apiKey.trim()) return 'missing_key';
  if (!config.model.trim()) return 'missing_model';
  if (config.provider === 'local') {
    const port = config.localPort ?? 0;
    if (!Number.isInteger(port) || port < 1 || port > 65_535) return 'invalid_port';
  }
  return null;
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
    default: {
      const base =
        config.provider === 'local'
          ? `http://localhost:${config.localPort}/v1`
          : CHAT_COMPLETIONS_BASE[config.provider];
      if (!base) throw new ProviderError('Unknown provider', null);
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (config.apiKey) headers.authorization = `Bearer ${config.apiKey}`;
      return {
        url: `${base}/chat/completions`,
        headers,
        body: { model: config.model, messages: [{ role: 'user', content: prompt }], max_tokens: MAX_OUTPUT_TOKENS },
        extract: (json) => {
          const text = at(json, ['choices', 0, 'message', 'content']);
          return typeof text === 'string' ? text : undefined;
        },
      };
    }
  }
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
    cache: 'no-store',
    redirect: 'error',
  });
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = at(json, ['error', 'message']);
    throw new ProviderError(typeof message === 'string' ? message.slice(0, 300) : `HTTP ${response.status}`, response.status);
  }
  const text = req.extract(json);
  if (!text) throw new ProviderError('Empty response from provider', response.status);
  return text;
}
