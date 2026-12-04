import type { DesignSessionRecord, DesignSessionStatus } from '@sdq/shared';

export type MaybePromise<T> = T | Promise<T>;

export interface SessionStore {
  upsert(record: DesignSessionRecord): MaybePromise<DesignSessionRecord>;
  getById(id: string, userId?: string): MaybePromise<DesignSessionRecord | null>;
  listByNickname(
    nickname: string,
    status?: DesignSessionStatus,
  ): MaybePromise<DesignSessionRecord[]>;
  delete(id: string, userId?: string): MaybePromise<void>;
  reset(): MaybePromise<void>;
}

/** Records are scoped by owner: the same id under two accounts is two sessions. */
export function sessionStoreKey(id: string, userId?: string): string {
  return userId ? `${userId}:${id}` : id;
}

export class InMemorySessionStore implements SessionStore {
  private byId = new Map<string, DesignSessionRecord>();

  upsert(record: DesignSessionRecord): DesignSessionRecord {
    const copy = { ...record, graph: structuredClone(record.graph) };
    this.byId.set(sessionStoreKey(copy.id, copy.userId), copy);
    return { ...copy, graph: structuredClone(copy.graph) };
  }

  getById(id: string, userId?: string): DesignSessionRecord | null {
    const found = this.byId.get(sessionStoreKey(id, userId));
    if (!found) {
      return null;
    }
    return { ...found, graph: structuredClone(found.graph) };
  }

  listByNickname(nickname: string, status?: DesignSessionStatus): DesignSessionRecord[] {
    return [...this.byId.values()]
      .filter((session) => session.playerNickname === nickname)
      .filter((session) => (status === undefined ? true : session.status === status))
      .map((session) => ({ ...session, graph: structuredClone(session.graph) }));
  }

  delete(id: string, userId?: string): void {
    this.byId.delete(sessionStoreKey(id, userId));
  }

  reset(): void {
    this.byId.clear();
  }
}
