import type { JudgePrompt, LlmClient } from './mock-llm-client';
import { parseLlmJsonContent } from './parse-llm-json';

export interface LlmConfig {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  /** Prazo de cada chamada à IA; a requisição é abortada depois disso. */
  timeoutMs?: number;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

interface AnthropicMessagesResponse {
  content?: Array<{ type?: string; text?: string }>;
  stop_reason?: string;
}

/** Room for the judge's full JSON answer on Anthropic models (2048 truncated it mid-object). */
export const ANTHROPIC_MAX_TOKENS = 8192;

/** Fixed seed for providers that support it (OpenAI-compatible `seed`). */
export const JUDGE_SEED = 7;

/** Anthropic API version sent on native Messages calls. */
export const ANTHROPIC_VERSION = '2023-06-01';

/** Native Anthropic Messages API when the base URL is Anthropic's (its OpenAI-compatible layer rejects the judge's request shape). */
export function isAnthropicBaseUrl(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname === 'api.anthropic.com';
  } catch {
    return false;
  }
}

async function failure(response: Response): Promise<Error> {
  let detail = '';
  try {
    detail = (await response.text()).replace(/\s+/g, ' ').trim().slice(0, 300);
  } catch {
    detail = '';
  }
  return new Error(`LLM request failed with status ${response.status}${detail ? `: ${detail}` : ''}`);
}

/** OpenAI-compatible LLM adapter (used when LLM_API_KEY is configured): one call, system + user, temperature 0. */
export function createLlmClient(config: LlmConfig): LlmClient {
  const baseUrl = (config.baseUrl?.trim() || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = config.model?.trim() || 'gpt-4o-mini';

  const timeoutMs = config.timeoutMs ?? 30_000;

  if (isAnthropicBaseUrl(baseUrl)) {
    return {
      async completeJson<T>(prompt: JudgePrompt): Promise<T> {
        const send = (deterministic: boolean) =>
          fetch(`${baseUrl}/messages`, {
            method: 'POST',
            headers: {
              'x-api-key': config.apiKey,
              'anthropic-version': ANTHROPIC_VERSION,
              'Content-Type': 'application/json',
            },
            signal: AbortSignal.timeout(timeoutMs),
            body: JSON.stringify({
              model,
              max_tokens: ANTHROPIC_MAX_TOKENS,
              // Models that no longer accept `temperature` answer 400: retry once with the model's default.
              ...(deterministic ? { temperature: 0 } : {}),
              ...(prompt.system ? { system: `${prompt.system}\n\nAnswer with a single JSON object and nothing else.` } : {}),
              messages: [{ role: 'user', content: prompt.text ?? JSON.stringify(prompt) }],
            }),
          });
        let response = await send(true);
        if (response.status === 400) response = await send(false);
        if (!response.ok) throw await failure(response);
        const payload = (await response.json()) as AnthropicMessagesResponse;
        const content = payload.content?.filter((part) => part.type === 'text').map((part) => part.text ?? '').join('');
        if (!content) throw new Error('LLM response missing message content');
        if (payload.stop_reason === 'max_tokens') throw new Error('LLM response truncated (max_tokens)');
        try {
          return parseLlmJsonContent<T>(content);
        } catch (error) {
          const head = content.replace(/\s+/g, ' ').slice(0, 200);
          throw new Error(`${error instanceof Error ? error.message : 'parse failed'}: ${head}`);
        }
      },
    };
  }

  return {
    async completeJson<T>(prompt: JudgePrompt): Promise<T> {
      const messages = [
        ...(prompt.system ? [{ role: 'system', content: prompt.system }] : []),
        { role: 'user', content: prompt.text ?? JSON.stringify(prompt) },
      ];
      const send = (deterministic: boolean) =>
        fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.apiKey}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify({
            model,
            response_format: { type: 'json_object' },
            // AD-132: the same drawing gets the same answer; seed where the provider honours it.
            ...(deterministic ? { temperature: 0, seed: JUDGE_SEED } : {}),
            messages,
          }),
        });
      let response = await send(true);
      // A provider that rejects temperature/seed answers 400: retry once with its defaults (its minimum).
      if (response.status === 400) response = await send(false);

      if (!response.ok) throw await failure(response);

      const payload = (await response.json()) as ChatCompletionResponse;
      const content = payload.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error('LLM response missing message content');
      }

      return parseLlmJsonContent<T>(content);
    },
  };
}
