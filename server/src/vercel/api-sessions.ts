import type { VercelRequest, VercelResponse } from '@vercel/node';
import { API_POLICIES } from '../platform/policies';
import { withApiGuard } from '../platform/request-guard';
import type { DesignSessionStatus } from '@sdq/shared';
import { parseSessionUpsertBody } from '../routes/sessions';
import { createKvSessionStore } from '../sessions/kv-store';
import { createSessionService, type SessionService } from '../sessions/service';
import type { AuthService } from '../auth/service';
import { cookieFromHeaders, requireAuthedUserWithNick } from '../auth/require-user';
import { logRouteError } from '../observability/route-error-log';

export const config = {
  maxDuration: 30,
};

const VALID_STATUSES: ReadonlySet<string> = new Set([
  'approved',
  'rejected',
  'partial',
  'in_progress',
]);

export interface SessionsHttpResponse {
  status: number;
  body: Record<string, unknown>;
}

export interface HandleSessionsRequestOptions {
  method?: string;
  url?: string;
  query?: Record<string, string | string[] | undefined>;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
  service?: SessionService;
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

function sessionIdFromRequest(
  url: string | undefined,
  query: HandleSessionsRequestOptions['query'],
): string | undefined {
  const fromQuery = firstQueryValue(query?.id) ?? firstQueryValue(query?.sessionId);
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
    const match = pathname.match(/\/api\/sessions\/([^/]+)\/?$/);
    if (match?.[1] && match[1] !== '') {
      return decodeURIComponent(match[1]);
    }
  } catch {
    // ignore malformed URL
  }
  return undefined;
}

function resolveService(
  options: HandleSessionsRequestOptions,
  route: string,
): { ok: true; service: SessionService } | { ok: false; response: SessionsHttpResponse } {
  if (options.service) {
    return { ok: true, service: options.service };
  }
  try {
    const store = createKvSessionStore(options.env ?? process.env);
    return { ok: true, service: createSessionService(store) };
  } catch (err) {
    logRouteError(route, err);
    const message = err instanceof Error ? err.message : 'Sessions store unavailable';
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

/** Shared sessions HTTP logic for the Hobby Vercel serverless route. */
export async function handleSessionsRequest(
  options: HandleSessionsRequestOptions,
): Promise<SessionsHttpResponse> {
  const method = (options.method ?? 'GET').toUpperCase();
  const env = options.env ?? process.env;
  const query = options.query ?? {};
  const sessionId = sessionIdFromRequest(options.url, query);
  const route = sessionId ? `${method} /api/sessions/:id` : `${method} /api/sessions`;
  const cookie = cookieFromHeaders(options.headers);
  const authed = await requireAuthedUserWithNick(cookie, env, options.authService, route);
  if (!authed.ok) {
    return { status: authed.status, body: authed.body };
  }
  const { user } = authed;
  const publicNickname = user.publicNickname!;

  const resolved = resolveService(options, route);
  if (!resolved.ok) {
    return resolved.response;
  }
  const { service } = resolved;

  try {
    return await dispatchSessionsRequest({
      method,
      sessionId,
      query,
      body: options.body,
      service,
      userId: user.userId,
      publicNickname,
    });
  } catch (err) {
    logRouteError(route, err);
    return {
      status: 503,
      body: {
        error: 'Service unavailable',
        message: err instanceof Error ? err.message : 'Sessions store unavailable',
      },
    };
  }
}

interface SessionsDispatch {
  method: string;
  sessionId: string | undefined;
  query: NonNullable<HandleSessionsRequestOptions['query']>;
  body: unknown;
  service: SessionService;
  userId: string;
  publicNickname: string;
}

async function dispatchSessionsRequest({
  method,
  sessionId,
  query,
  body,
  service,
  userId,
  publicNickname,
}: SessionsDispatch): Promise<SessionsHttpResponse> {

  if (method === 'PUT') {
    if (!sessionId) {
      return {
        status: 400,
        body: {
          error: 'Invalid request',
          message: 'session id path parameter is required',
        },
      };
    }
    const parsed = parseSessionUpsertBody(body, sessionId);
    if (!parsed.ok) {
      return {
        status: 400,
        body: {
          error: 'Invalid request',
          message: parsed.message,
        },
      };
    }
    const result = await service.upsert({
      ...parsed.input,
      playerNickname: publicNickname,
      userId,
    });
    if (!result.ok) {
      return {
        status: result.code === 'SESSION_CONFLICT' ? 409 : 400,
        body: {
          error: 'Invalid request',
          message: result.message,
          code: result.code,
        },
      };
    }
    return { status: 200, body: result.record as unknown as Record<string, unknown> };
  }

  if (method === 'GET') {
    if (sessionId) {
      const session = await service.get(sessionId, userId);
      if (!session || session.userId !== userId) {
        return {
          status: 404,
          body: {
            error: 'Not found',
            message: `Session not found: ${sessionId}`,
          },
        };
      }
      return { status: 200, body: session as unknown as Record<string, unknown> };
    }

    const statusRaw = firstQueryValue(query.status);
    let status: DesignSessionStatus | undefined;
    if (statusRaw !== undefined) {
      if (!VALID_STATUSES.has(statusRaw)) {
        return {
          status: 400,
          body: {
            error: 'Invalid request',
            message: 'status must be approved, rejected, partial, or in_progress',
          },
        };
      }
      status = statusRaw as DesignSessionStatus;
    }

    const sessions = await service.list(publicNickname, status);
    return {
      status: 200,
      body: { nickname: publicNickname, sessions },
    };
  }

  return {
    status: 405,
    body: {
      error: 'Method not allowed',
      message: 'Use GET /api/sessions or PUT /api/sessions/:id',
    },
  };
}

async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const result = await handleSessionsRequest({
    method: req.method,
    url: req.url,
    query: req.query as Record<string, string | string[] | undefined>,
    headers: req.headers as Record<string, string | string[] | undefined>,
    body: req.body,
    env: process.env,
  });
  res.status(result.status).json(result.body);
}

export default withApiGuard(API_POLICIES.sessions, handler);
