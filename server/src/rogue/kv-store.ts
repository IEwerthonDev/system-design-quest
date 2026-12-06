import { createClient } from '@vercel/kv';
import type { RogueEntry, RogueStore } from './store';

/** The KV calls the Ultimato store needs (mockable). */
export interface RogueKvClient {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, opts?: { ex?: number; nx?: boolean }): Promise<unknown>;
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
}

export class KvRogueStore implements RogueStore {
  constructor(private readonly kv: RogueKvClient) {}

  async getBoard(key: string): Promise<RogueEntry[]> {
    const raw = await this.kv.get<RogueEntry[]>(key);
    return Array.isArray(raw) ? raw : [];
  }

  async putBoard(key: string, entries: RogueEntry[], ttlSeconds: number): Promise<void> {
    await this.kv.set(key, entries, { ex: ttlSeconds });
  }

  async claimFirst(date: string, userId: string, ttlSeconds: number): Promise<boolean> {
    const set = await this.kv.set(`rogue:first:${date}:${userId}`, 1, { nx: true, ex: ttlSeconds });
    return set != null;
  }

  async incr(key: string, ttlSeconds: number): Promise<number> {
    const value = await this.kv.incr(key);
    if (value === 1) await this.kv.expire(key, ttlSeconds);
    return value;
  }
}

export function createKvRogueStore(env: NodeJS.ProcessEnv = process.env, client?: RogueKvClient): KvRogueStore {
  if (client) return new KvRogueStore(client);
  const url = env.KV_REST_API_URL;
  const token = env.KV_REST_API_TOKEN;
  if (!url || !token) throw new Error('Vercel KV is not configured: set KV_REST_API_URL and KV_REST_API_TOKEN');
  return new KvRogueStore(createClient({ url, token }) as unknown as RogueKvClient);
}
