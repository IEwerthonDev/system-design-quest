/** O pouco do KV que os limites usam: comandos simples, 1 comando do Upstash cada (EVAL cobra 1 + cada chamada interna). */
export interface KvCounterClient {
  incr(key: string): Promise<number>;
  decr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
  ping(): Promise<unknown>;
}

let cached: { url: string; client: KvCounterClient } | null = null;

/** Cliente KV (Upstash via @vercel/kv) compartilhado pela instância; null quando o KV não está configurado. */
export function sharedKv(env: NodeJS.ProcessEnv = process.env): KvCounterClient | null {
  const url = env.KV_REST_API_URL?.trim();
  const token = env.KV_REST_API_TOKEN?.trim();
  if (!url || !token) return null;
  if (cached?.url === url) return cached.client;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createClient } = require('@vercel/kv') as typeof import('@vercel/kv');
  const client = createClient({ url, token }) as unknown as KvCounterClient;
  cached = { url, client };
  return client;
}
