import type { ProgressState } from '@sdq/shared';

export interface ProgressApiOptions {
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

export interface RemoteProgress {
  state: ProgressState;
  xp: number;
}

function baseUrl(options: ProgressApiOptions): string {
  if (options.baseUrl !== undefined) return options.baseUrl;
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) return import.meta.env.VITE_API_URL;
  return '';
}

/** null when signed out (401) or the route is unavailable. */
export async function fetchRemoteProgress(options: ProgressApiOptions = {}): Promise<RemoteProgress | null> {
  const fetchFn = options.fetchFn ?? fetch;
  const res = await fetchFn(`${baseUrl(options)}/api/progress`, { method: 'GET', credentials: 'include' });
  if (!res.ok) return null;
  return (await res.json()) as RemoteProgress;
}

export async function putRemoteProgress(state: ProgressState, options: ProgressApiOptions = {}): Promise<RemoteProgress | null> {
  const fetchFn = options.fetchFn ?? fetch;
  const res = await fetchFn(`${baseUrl(options)}/api/progress`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(state),
  });
  if (!res.ok) return null;
  return (await res.json()) as RemoteProgress;
}
