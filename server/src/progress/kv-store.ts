import { sanitizeProgress, type ProgressState } from '@sdq/shared';
import { createKvClient } from '../sessions/kv-store';
import { progressKey, type ProgressStore } from './store';

/** The two calls the progress store needs (mockable). */
export interface ProgressKvClient {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<unknown>;
}

export class KvProgressStore implements ProgressStore {
  constructor(private readonly kv: ProgressKvClient) {}

  async get(userId: string): Promise<ProgressState | null> {
    const raw = await this.kv.get<unknown>(progressKey(userId));
    return raw ? sanitizeProgress(raw) : null;
  }

  async put(userId: string, state: ProgressState): Promise<void> {
    await this.kv.set(progressKey(userId), state);
  }
}

export function createKvProgressStore(env: NodeJS.ProcessEnv = process.env, client?: ProgressKvClient): KvProgressStore {
  return new KvProgressStore(client ?? createKvClient(env));
}
