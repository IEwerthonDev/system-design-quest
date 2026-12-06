import type { VercelRequest, VercelResponse } from '@vercel/node';
import { API_POLICIES } from '../platform/policies';
import { withApiGuard } from '../platform/request-guard';
import { LEADERBOARD_DEFAULT_LIMIT } from '@sdq/shared';
import { resolveLeaderboardBoard } from '../leaderboard/season';
import { TIME_RANKING_RETIRED } from '../routes/leaderboard';
import { createKvLeaderboardStore } from '../leaderboard/kv-store';
import {
  createLeaderboardService,
  type LeaderboardService,
} from '../leaderboard/service';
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
  if (method === 'POST') {
    return { status: 410, body: TIME_RANKING_RETIRED };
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
      message: 'Use GET /api/leaderboard/:problemId',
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

/** GET público com cache curto na CDN; POST responde 410 desde a AD-066 e segue com o limite de escrita. */
export default function guardedLeaderboard(req: VercelRequest, res: VercelResponse): Promise<void> {
  return (req.method ?? 'GET').toUpperCase() === 'POST' ? writeGuard(req, res) : readGuard(req, res);
}
