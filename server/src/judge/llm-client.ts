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

/** Fixed seed for providers that support it (OpenAI-compatible `seed`). */
export const JUDGE_SEED = 7;

/** OpenAI-compatible LLM adapter (used when LLM_API_KEY is configured): one call, system + user, temperature 0. */
export function createLlmClient(config: LlmConfig): LlmClient {
  const baseUrl = (config.baseUrl?.trim() || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = config.model?.trim() || 'gpt-4o-mini';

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
          signal: AbortSignal.timeout(config.timeoutMs ?? 30_000),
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

      if (!response.ok) {
        throw new Error(`LLM request failed with status ${response.status}`);
      }

      const payload = (await response.json()) as ChatCompletionResponse;
      const content = payload.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error('LLM response missing message content');
      }

      return parseLlmJsonContent<T>(content);
    },
  };
}
