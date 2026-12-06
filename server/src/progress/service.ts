import { emptyProgress, levelOf, mergeProgress, settleAchievements, sanitizeProgress, totalXp, type ProgressState } from '@sdq/shared';
import type { AuthService } from '../auth/service';
import { cookieFromHeaders, requireAuthedUserWithNick } from '../auth/require-user';
import { logRouteError } from '../observability/route-error-log';
import { createKvProgressStore } from './kv-store';
import type { ProgressStore } from './store';

export const PROGRESS_BODY_LIMIT = 64 * 1024;

export interface ProgressHttpResponse {
  status: number;
  body: Record<string, unknown>;
}

export interface HandleProgressRequestOptions {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
  /** Raw body length in bytes when known (Content-Length or the raw string). */
  bodyBytes?: number;
  store?: ProgressStore;
  authService?: AuthService;
  env?: NodeJS.ProcessEnv;
  now?: () => string;
}

function payload(state: ProgressState): Record<string, unknown> {
  const xp = totalXp(state);
  return { state, xp, level: levelOf(xp) };
}

function bodySize(options: HandleProgressRequestOptions): number {
  if (options.bodyBytes != null) return options.bodyBytes;
  const raw = options.headers?.['content-length'];
  const declared = Number(Array.isArray(raw) ? raw[0] : raw);
  if (Number.isFinite(declared) && declared > 0) return declared;
  if (typeof options.body === 'string') return Buffer.byteLength(options.body);
  try {
    return Buffer.byteLength(JSON.stringify(options.body ?? null));
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/**
 * GET returns the stored state; PUT merges the client state into it (max/union) and returns the
 * merged state with totals recomputed here. Client totals are never trusted (AD-053).
 */
export async function handleProgressRequest(options: HandleProgressRequestOptions): Promise<ProgressHttpResponse> {
  const method = (options.method ?? 'GET').toUpperCase();
  const route = `${method} /api/progress`;
  if (method !== 'GET' && method !== 'PUT') {
    return { status: 405, body: { error: 'Method not allowed', message: 'Use GET or PUT /api/progress' } };
  }
  const env = options.env ?? process.env;
  const authed = await requireAuthedUserWithNick(cookieFromHeaders(options.headers), env, options.authService, route);
  if (!authed.ok) return { status: authed.status, body: authed.body };
  const userId = authed.user.userId;

  if (method === 'PUT' && bodySize(options) > PROGRESS_BODY_LIMIT) {
    return { status: 413, body: { error: 'Payload too large', message: 'Progress body is limited to 64 KB' } };
  }
  let incoming: ProgressState | null = null;
  if (method === 'PUT') {
    let body = options.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body) as unknown;
      } catch {
        body = null;
      }
    }
    incoming = sanitizeProgress(body);
    if (!incoming) return { status: 400, body: { error: 'Invalid request', message: 'Body must be a valid progress state (v: 2)' } };
  }

  let store: ProgressStore;
  try {
    store = options.store ?? createKvProgressStore(env);
  } catch (err) {
    logRouteError(route, err);
    return { status: 503, body: { error: 'Service unavailable', message: 'Progress store unavailable' } };
  }

  try {
    const at = (options.now ?? (() => new Date().toISOString()))();
    const stored = settleAchievements((await store.get(userId)) ?? emptyProgress(), at).state;
    if (!incoming) return { status: 200, body: payload(stored) };
    const merged = settleAchievements(mergeProgress(stored, incoming), at).state;
    await store.put(userId, merged);
    return { status: 200, body: payload(merged) };
  } catch (err) {
    logRouteError(route, err);
    return { status: 503, body: { error: 'Service unavailable', message: 'Progress store unavailable' } };
  }
}
