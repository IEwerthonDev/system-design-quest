import type { ProgressState } from '@sdq/shared';

/** Per-user progression record (AD-053). Keys are scoped by the authenticated user id. */
export interface ProgressStore {
  get(userId: string): Promise<ProgressState | null>;
  put(userId: string, state: ProgressState): Promise<void>;
}

export function progressKey(userId: string): string {
  return `prog:${userId}`;
}

export class InMemoryProgressStore implements ProgressStore {
  private readonly map = new Map<string, ProgressState>();

  async get(userId: string): Promise<ProgressState | null> {
    const v = this.map.get(progressKey(userId));
    return v ? structuredClone(v) : null;
  }

  async put(userId: string, state: ProgressState): Promise<void> {
    this.map.set(progressKey(userId), structuredClone(state));
  }
}
