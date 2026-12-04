import { createClient } from '@vercel/kv';
import type { DesignSessionRecord, DesignSessionStatus } from '@sdq/shared';
import type { SessionStore } from './store';

/** Minimal Redis/KV surface used by KvSessionStore (mockable in unit tests). */
export interface KvClient {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<unknown>;
  del(...keys: string[]): Promise<number>;
  sadd(key: string, ...members: string[]): Promise<number>;
  smembers(key: string): Promise<string[]>;
  srem(key: string, ...members: string[]): Promise<number>;
  /** Optional SCAN/KEYS for cron cleanup (pattern e.g. `sess:*`). */
  keys?(pattern: string): Promise<string[]>;
  /** Optional INCR for daily stats aggregates. */
  incr?(key: string): Promise<number>;
}

export const SESSION_MAX_AGE_DAYS = 90;

/** True when session `updatedAt` is older than maxAgeDays relative to nowMs. */
export function isSessionOlderThan(
  updatedAt: string,
  nowMs: number,
  maxAgeDays: number = SESSION_MAX_AGE_DAYS,
): boolean {
  const updatedMs = Date.parse(updatedAt);
  if (Number.isNaN(updatedMs)) {
    return false;
  }
  const maxAgeMs = maxAgeDays * 24 * 60 * 60 * 1000;
  return updatedMs < nowMs - maxAgeMs;
}

function sessionRef(id: string, userId?: string): string {
  return userId ? `${userId}:${id}` : id;
}

function sessionKey(ref: string): string {
  return `sess:${ref}`;
}

function nicknameIndexKey(nickname: string): string {
  return `sessidx:${nickname}`;
}

export class KvSessionStore implements SessionStore {
  private readonly trackedSessionRefs = new Set<string>();
  private readonly trackedNicknames = new Set<string>();

  constructor(private readonly kv: KvClient) {}

  async upsert(record: DesignSessionRecord): Promise<DesignSessionRecord> {
    const copy = cloneRecord(record);
    const ref = sessionRef(copy.id, copy.userId);
    const previous = await this.kv.get<DesignSessionRecord>(sessionKey(ref));

    await this.kv.set(sessionKey(ref), copy);
    await this.kv.sadd(nicknameIndexKey(copy.playerNickname), ref);
    this.trackedSessionRefs.add(ref);
    this.trackedNicknames.add(copy.playerNickname);

    if (previous && previous.playerNickname !== copy.playerNickname) {
      await this.kv.srem(nicknameIndexKey(previous.playerNickname), ref);
    }
    if (copy.userId) {
      await this.dropLegacyCopy(copy.id, copy.userId);
    }

    return cloneRecord(copy);
  }

  async getById(id: string, userId?: string): Promise<DesignSessionRecord | null> {
    const found = await this.kv.get<DesignSessionRecord>(sessionKey(sessionRef(id, userId)));
    if (found) {
      return cloneRecord(found);
    }
    if (!userId) {
      return null;
    }
    const legacy = await this.kv.get<DesignSessionRecord>(sessionKey(id));
    return legacy && legacy.userId === userId ? cloneRecord(legacy) : null;
  }

  async listByNickname(
    nickname: string,
    status?: DesignSessionStatus,
  ): Promise<DesignSessionRecord[]> {
    const refs = await this.kv.smembers(nicknameIndexKey(nickname));
    const records: DesignSessionRecord[] = [];
    for (const ref of refs) {
      const session = await this.kv.get<DesignSessionRecord>(sessionKey(ref));
      if (!session || session.playerNickname !== nickname) {
        continue;
      }
      if (status !== undefined && session.status !== status) {
        continue;
      }
      records.push(cloneRecord(session));
    }
    return records;
  }

  async delete(id: string, userId?: string): Promise<void> {
    const ref = sessionRef(id, userId);
    const existing = await this.kv.get<DesignSessionRecord>(sessionKey(ref));
    if (existing) {
      await this.deleteRef(ref, existing);
    }
    if (userId) {
      await this.dropLegacyCopy(id, userId);
    }
  }

  private async deleteRef(ref: string, existing: DesignSessionRecord): Promise<void> {
    await this.kv.del(sessionKey(ref));
    await this.kv.srem(nicknameIndexKey(existing.playerNickname), ref);
    this.trackedSessionRefs.delete(ref);
  }

  private async dropLegacyCopy(id: string, userId: string): Promise<void> {
    const legacy = await this.kv.get<DesignSessionRecord>(sessionKey(id));
    if (legacy && legacy.userId === userId) {
      await this.deleteRef(id, legacy);
    }
  }

  /**
   * Delete sessions whose updatedAt is older than maxAgeDays.
   * Uses `keys('sess:*')` when available; otherwise scans in-memory tracked keys.
   */
  async deleteOlderThan(
    nowMs: number = Date.now(),
    maxAgeDays: number = SESSION_MAX_AGE_DAYS,
  ): Promise<{ deleted: number; scanned: number }> {
    let refs: string[] = [];
    if (this.kv.keys) {
      const keys = await this.kv.keys('sess:*');
      refs = keys
        .map((key) => (key.startsWith('sess:') ? key.slice('sess:'.length) : ''))
        .filter((ref) => ref.length > 0);
    } else {
      refs = [...this.trackedSessionRefs];
    }

    let deleted = 0;
    for (const ref of refs) {
      const session = await this.kv.get<DesignSessionRecord>(sessionKey(ref));
      if (!session) {
        continue;
      }
      if (isSessionOlderThan(session.updatedAt, nowMs, maxAgeDays)) {
        await this.deleteRef(ref, session);
        deleted += 1;
      }
    }
    return { deleted, scanned: refs.length };
  }

  async reset(): Promise<void> {
    for (const ref of [...this.trackedSessionRefs]) {
      const session = await this.kv.get<DesignSessionRecord>(sessionKey(ref));
      if (session) {
        await this.deleteRef(ref, session);
      }
    }
    for (const nickname of this.trackedNicknames) {
      await this.kv.del(nicknameIndexKey(nickname));
    }
    this.trackedSessionRefs.clear();
    this.trackedNicknames.clear();
  }
}

export function createKvSessionStore(
  env: NodeJS.ProcessEnv = process.env,
  client?: KvClient,
): KvSessionStore {
  if (client) {
    return new KvSessionStore(client);
  }

  return new KvSessionStore(createKvClient(env));
}

/** Build Upstash/Vercel KV client from env (throws when missing). */
export function createKvClient(env: NodeJS.ProcessEnv = process.env): KvClient {
  const url = env.KV_REST_API_URL;
  const token = env.KV_REST_API_TOKEN;
  if (!url || !token) {
    throw new Error(
      'Vercel KV is not configured: set KV_REST_API_URL and KV_REST_API_TOKEN',
    );
  }

  const kv = createClient({ url, token });
  return kv as unknown as KvClient;
}

function cloneRecord(record: DesignSessionRecord): DesignSessionRecord {
  return structuredClone(record);
}
