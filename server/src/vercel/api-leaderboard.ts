import type { VercelRequest, VercelResponse } from '@vercel/node';
import { API_POLICIES } from '../platform/policies';
import { withApiGuard } from '../platform/request-guard';
import { LEADERBOARD_DEFAULT_LIMIT } from '@sdq/shared';
import { resolveLeaderboardBoard } from '../leaderboard/season';
import { parseLeaderboardSubmitBody } from '../routes/leaderboard';
import { createKvLeaderboardStore } from '../leaderboard/kv-store';
import {
  createLeaderboardService,
  type LeaderboardService,
} from '../leaderboard/service';
import type { AuthService } from '../auth/service';
import { cookieFromHeaders, requireAuthedUserWithNick } from '../auth/require-user';
import { logRouteError } from '../observability/route-error-log';

export const config = {
  maxDuration: 30,
};

export interface LeaderboardHttpResponse {
  status: number;
  body: Record<string, unknown>;
}

export interface HandleLeaderboardRequestOptions {
  method?: string;
  url?: string;
  query?: Record<string, string | string[] | undefined>;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
  service?: LeaderboardService;
  authService?: AuthService;
  env?: NodeJS.ProcessEnv;
}

function firstQueryValue(
  value: string | string[] | undefined,
): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}

function problemIdFromRequest(
  url: string | undefined,
  query: HandleLeaderboardRequestOptions['query'],
): string | undefined {
  const fromQuery = firstQueryValue(query?.problemId);
  if (fromQuery && fromQuery.trim()) {
    return fromQuery.trim();
  }
  if (!url) {
    return undefined;
  }
  try {
    const pathname = url.startsWith('http')
      ? new URL(url).pathname
      : url.split('?')[0] ?? url;
    const match = pathname.match(/\/api\/leaderboard\/([^/]+)\/?$/);
    if (match?.[1] && match[1] !== '') {
      return decodeURIComponent(match[1]);
    }
  } catch {
    // ignore malformed URL
  }
  return undefined;
}

function routeFor(method: string): string {
  return method === 'POST' ? 'POST /api/leaderboard' : `${method} /api/leaderboard/:problemId`;
}

function resolveService(
  options: HandleLeaderboardRequestOptions,
  route: string,
): { ok: true; service: LeaderboardService } | { ok: false; response: LeaderboardHttpResponse } {
  if (options.service) {
    return { ok: true, service: options.service };
  }
  try {
    const store = createKvLeaderboardStore(options.env ?? process.env);
    return { ok: true, service: createLeaderboardService(store) };
  } catch (err) {
    logRouteError(route, err);
    const message = err instanceof Error ? err.message : 'Leaderboard store unavailable';
    return {
      ok: false,
      response: {
        status: 503,
        body: {
          error: 'Service unavailable',
          message,
        },
      },
    };
  }
}

/** Shared leaderboard HTTP logic for the Hobby Vercel serverless route. */
export async function handleLeaderboardRequest(
  options: HandleLeaderboardRequestOptions,
): Promise<LeaderboardHttpResponse> {
  const method = (options.method ?? 'GET').toUpperCase();
  const route = routeFor(method);
  const resolved = resolveService(options, route);
  if (!resolved.ok) {
    return resolved.response;
  }
  const { service } = resolved;
  const query = options.query ?? {};
  const env = options.env ?? process.env;

  if (method === 'POST') {
    const cookie = cookieFromHeaders(options.headers);
    const authed = await requireAuthedUserWithNick(cookie, env, options.authService, route);
    if (!authed.ok) {
      return { status: authed.status, body: authed.body };
    }
    const parsed = parseLeaderboardSubmitBody(options.body);
    if (!parsed.ok) {
      return {
        status: 400,
        body: parsed.code
          ? { error: 'Archived problem', code: parsed.code, message: parsed.message }
          : { error: 'Invalid request', message: parsed.message },
      };
    }

    let result;
    try {
      result = await service.submit({
        ...parsed.input,
        playerNickname: authed.user.publicNickname!,
      });
    } catch (err) {
      logRouteError(route, err);
      return {
        status: 503,
        body: {
          error: 'Service unavailable',
          message: err instanceof Error ? err.message : 'Leaderboard store unavailable',
        },
      };
    }
    if (!result.ok) {
      if (result.code === 'NOT_QUALIFYING') {
        return {
          status: 422,
          body: {
            error: 'Not qualifying',
            message: result.message,
          },
        };
      }
      return {
        status: 400,
        body: {
          error: result.code === 'ARCHIVED_PROBLEM' ? 'Archived problem' : 'Invalid request',
          ...(result.code === 'ARCHIVED_PROBLEM' ? { code: result.code } : {}),
          message: result.message,
        },
      };
    }

    return { status: 201, body: result.entry as unknown as Record<string, unknown> };
  }

  if (method === 'GET') {
    const problemId = problemIdFromRequest(options.url, query);
    if (!problemId) {
      return {
        status: 400,
        body: {
          error: 'Invalid request',
          message: 'problemId is required',
        },
      };
    }
    const board = resolveLeaderboardBoard(problemId, firstQueryValue(query.season));
    if (!board.ok) {
      return {
        status: 400,
        body: {
          error: 'Invalid request',
          message: board.message,
        },
      };
    }

    const limitRaw = firstQueryValue(query.limit);
    let limit = LEADERBOARD_DEFAULT_LIMIT;
    if (limitRaw !== undefined) {
      const parsedLimit = Number(limitRaw);
      if (!Number.isFinite(parsedLimit) || parsedLimit < 1) {
        return {
          status: 400,
          body: {
            error: 'Invalid request',
            message: 'limit must be a positive number',
          },
        };
      }
      limit = Math.min(Math.floor(parsedLimit), LEADERBOARD_DEFAULT_LIMIT);
    }

    let entries;
    try {
      entries = await service.list(problemId, limit, board.season);
    } catch (err) {
      logRouteError(route, err);
      return {
        status: 503,
        body: {
          error: 'Service unavailable',
          message: err instanceof Error ? err.message : 'Leaderboard store unavailable',
        },
      };
    }
    return {
      status: 200,
      body: { problemId, season: board.season, frozen: board.frozen, entries },
    };
  }

  return {
    status: 405,
    body: {
      error: 'Method not allowed',
      message: 'Use GET /api/leaderboard/:problemId or POST /api/leaderboard',
    },
  };
}

async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const result = await handleLeaderboardRequest({
    method: req.method,
    url: req.url,
    query: req.query as Record<string, string | string[] | undefined>,
    headers: req.headers as Record<string, string | string[] | undefined>,
    body: req.body,
    env: process.env,
  });
  res.status(result.status).json(result.body);
}

const readGuard = withApiGuard(API_POLICIES.leaderboardRead, handler);
const writeGuard = withApiGuard(API_POLICIES.leaderboardWrite, handler);

/** GET público com cache curto na CDN; POST com limite de escrita por IP e conta. */
export default function guardedLeaderboard(req: VercelRequest, res: VercelResponse): Promise<void> {
  return (req.method ?? 'GET').toUpperCase() === 'POST' ? writeGuard(req, res) : readGuard(req, res);
}
