import { getRuleset, isUtcDate, parseSeed } from '@sdq/shared';
import type { AuthService } from '../auth/service';
import { cookieFromHeaders, requireAuthedUserWithNick } from '../auth/require-user';
import { logRouteError } from '../observability/route-error-log';
import { createKvRogueStore } from './kv-store';
import { createRogueService, type RogueService } from './service';
import type { RogueEntry } from './store';

export const ROGUE_BODY_LIMIT = 256 * 1024;

export interface RogueHttpResponse {
  status: number;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
}

export interface HandleRogueRequestOptions {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
  bodyBytes?: number;
  service?: RogueService;
  authService?: AuthService;
  env?: NodeJS.ProcessEnv;
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function bodySize(options: HandleRogueRequestOptions): number {
  if (options.bodyBytes != null) return options.bodyBytes;
  const declared = Number(first(options.headers?.['content-length']));
  if (Number.isFinite(declared) && declared > 0) return declared;
  if (typeof options.body === 'string') return Buffer.byteLength(options.body);
  try {
    return Buffer.byteLength(JSON.stringify(options.body ?? null));
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

function publicEntry(e: RogueEntry): Record<string, unknown> {
  return { nickname: e.nickname, score: e.score, result: e.result, rounds: e.rounds, wounded: e.wounded, createdAt: e.createdAt };
}

function unavailable(route: string, err: unknown): RogueHttpResponse {
  logRouteError(route, err);
  return { status: 503, body: { error: 'Service unavailable', message: 'Ultimato store unavailable' } };
}

function invalid(message: string): RogueHttpResponse {
  return { status: 400, body: { error: 'Invalid request', message } };
}

/**
 * POST /api/rogue: the client sends only its command log; the server replays it and stores the
 * score it computed (AD-058). GET /api/rogue?board=daily&date=… | ?board=seed&seed=…&rules=…
 */
export async function handleRogueRequest(options: HandleRogueRequestOptions): Promise<RogueHttpResponse> {
  const method = (options.method ?? 'GET').toUpperCase();
  const route = `${method} /api/rogue`;
  const env = options.env ?? process.env;
  if (method !== 'GET' && method !== 'POST') return { status: 405, body: { error: 'Method not allowed', message: 'Use GET or POST /api/rogue' } };

  let user: { userId: string; publicNickname?: string | null } | null = null;
  if (method === 'POST') {
    const authed = await requireAuthedUserWithNick(cookieFromHeaders(options.headers), env, options.authService, route);
    if (!authed.ok) return { status: authed.status, body: authed.body };
    user = authed.user;
    if (bodySize(options) > ROGUE_BODY_LIMIT) return { status: 413, body: { error: 'Payload too large', message: 'Run logs are limited to 256 KB' } };
  }

  let service: RogueService;
  try {
    service = options.service ?? createRogueService(createKvRogueStore(env));
  } catch (err) {
    return unavailable(route, err);
  }

  if (method === 'POST') {
    let log = options.body;
    if (typeof log === 'string') {
      try {
        log = JSON.parse(log) as unknown;
      } catch {
        return invalid('Body must be JSON');
      }
    }
    try {
      const out = await service.submit({ userId: user!.userId, nickname: user!.publicNickname ?? '', log });
      if (!out.ok && out.status === 429) return { status: 429, headers: { 'Retry-After': '3600' }, body: { error: 'Rate limit exceeded', code: out.code } };
      if (!out.ok) return { status: 422, body: { error: 'Run rejected', code: out.code, ...(out.index != null ? { index: out.index } : {}) } };
      return { status: 200, body: { ok: true, score: out.score, result: out.result, official: out.official, rank: out.rank } };
    } catch (err) {
      return unavailable(route, err);
    }
  }

  const query = options.query ?? {};
  const board = first(query.board);
  try {
    if (board === 'daily') {
      const date = first(query.date) ?? '';
      if (!isUtcDate(date)) return invalid('date must be YYYY-MM-DD');
      return { status: 200, body: { board, date, entries: (await service.daily(date)).map(publicEntry) } };
    }
    if (board === 'seed') {
      const seed = parseSeed(first(query.seed));
      const rules = first(query.rules) ?? '';
      if (seed == null) return invalid('seed must be a uint32');
      if (!getRuleset(rules)) return invalid('unknown rules');
      return { status: 200, body: { board, seed, rules, entries: (await service.bySeed(seed, rules)).map(publicEntry) } };
    }
  } catch (err) {
    return unavailable(route, err);
  }
  return invalid('board must be daily or seed');
}
