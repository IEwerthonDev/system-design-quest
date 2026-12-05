import { mergeProgress, type ProgressState } from '@sdq/shared';
import { loadProgressState, saveProgressState } from '../storage/progress';
import { fetchRemoteProgress, putRemoteProgress, type ProgressApiOptions } from './progress-api';

let synced = false;

export function isProgressSynced(): boolean {
  return synced;
}

export function resetProgressSyncForTests(): void {
  synced = false;
}

/**
 * Signed in: GET the account progress, merge it with this browser (max/union, nothing lost),
 * save locally and PUT back when the account lacks something (AD-053).
 */
export async function syncProgress(options: ProgressApiOptions & { storage?: Storage } = {}): Promise<ProgressState | null> {
  try {
    const remote = await fetchRemoteProgress(options);
    if (!remote) return null;
    const local = loadProgressState(options.storage);
    const merged = mergeProgress(local, remote.state);
    saveProgressState(merged, options.storage);
    if (JSON.stringify(merged) !== JSON.stringify(mergeProgress(remote.state, remote.state))) {
      await putRemoteProgress(merged, options);
    }
    synced = true;
    return merged;
  } catch {
    return null;
  }
}

/** Fire-and-forget after an event; a failure retries on the next sync. */
export function pushProgress(state: ProgressState, options: ProgressApiOptions = {}): void {
  if (!synced) return;
  void putRemoteProgress(state, options).catch(() => {
    synced = false;
  });
}
