import type { VercelRequest, VercelResponse } from '@vercel/node';
import { parseCookieHeader, verifySessionToken } from '../auth/session-cookie';
import { logRouteError } from '../observability/route-error-log';
import { NO_STORE, publicCacheHeader, type PublicCache } from './cache-control';
import { clientIp, headerValue, type HeaderBag } from './client-ip';
import { sharedKv } from './kv';
import { createRateLimiter, type RateLimiter, type RateWindow } from './rate-limit';

export interface ApiPolicy {
  /** Nome curto da rota; vira prefixo das chaves de rate limit (`rl:<name>:ip:...`). */
  name: string;
  methods: readonly string[];
  maxBodyBytes: number;
  ipLimits: readonly RateWindow[];
  /** Com sessão válida, conta também por usuário (além do IP). */
  userLimits?: readonly RateWindow[];
  /** Só para GET 2xx sem dado do usuário; o resto sai `no-store`. */
  publicCache?: PublicCache;
}

export type GuardedHandler = (req: VercelRequest, res: VercelResponse, ctx: GuardContext) => Promise<void> | void;

export interface GuardContext {
  ip: string;
  userId: string | null;
  policy: ApiPolicy;
}

export interface GuardDeps {
  env?: NodeJS.ProcessEnv;
  limiter?: RateLimiter;
}

export interface GuardRejection {
  status: number;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

let defaultLimiter: { url: string | undefined; limiter: RateLimiter } | null = null;

function limiterFor(env: NodeJS.ProcessEnv): RateLimiter {
  const url = env.KV_REST_API_URL;
  if (defaultLimiter && defaultLimiter.url === url) return defaultLimiter.limiter;
  let kv = null;
  try {
    kv = sharedKv(env);
  } catch (err) {
    logRouteError('rate-limit kv', err);
  }
  const limiter = createRateLimiter({ kv, onKvError: (err) => logRouteError('rate-limit kv', err) });
  defaultLimiter = { url, limiter };
  return limiter;
}

/** Tamanho do corpo: `content-length` quando vem; senão, o JSON que a Vercel já parseou. */
export function bodyBytes(headers: HeaderBag | undefined, body: unknown): number {
  const declared = Number(headerValue(headers, 'content-length'));
  if (Number.isFinite(declared) && declared > 0) return declared;
  if (body == null || body === '') return 0;
  if (typeof body === 'string') return Buffer.byteLength(body);
  if (Buffer.isBuffer(body)) return body.length;
  try {
    return Buffer.byteLength(JSON.stringify(body));
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/** userId da sessão (JWT assinado, verificado só com CPU); sem segredo ou cookie inválido = null. */
export async function sessionUserId(headers: HeaderBag | undefined, env: NodeJS.ProcessEnv): Promise<string | null> {
  const secret = env.AUTH_SECRET?.trim();
  const token = parseCookieHeader(headerValue(headers, 'cookie'));
  if (!secret || !token) return null;
  const claims = await verifySessionToken(token, secret);
  return claims?.userId ?? null;
}

export function rateLimitedResponse(retryAfterSec: number): GuardRejection {
  return {
    status: 429,
    headers: { 'Retry-After': String(retryAfterSec), 'Cache-Control': NO_STORE },
    body: {
      error: 'RATE_LIMITED',
      message: `Too many requests. Try again in ${retryAfterSec} s.`,
      retryAfterSec,
    },
  };
}

/** Checagens antes do handler: método, tamanho do corpo e rate limit (IP e usuário). */
export async function evaluateGuard(
  policy: ApiPolicy,
  input: { method?: string; headers?: HeaderBag; body?: unknown; socketAddress?: string },
  deps: GuardDeps = {},
): Promise<{ ok: true; ctx: GuardContext } | { ok: false; rejection: GuardRejection }> {
  const env = deps.env ?? process.env;
  const method = (input.method ?? 'GET').toUpperCase();
  if (!policy.methods.includes(method)) {
    return {
      ok: false,
      rejection: {
        status: 405,
        headers: { Allow: policy.methods.join(', '), 'Cache-Control': NO_STORE },
        body: { error: 'Method not allowed', message: `Use ${policy.methods.join(' or ')}` },
      },
    };
  }
  if (bodyBytes(input.headers, input.body) > policy.maxBodyBytes) {
    return {
      ok: false,
      rejection: {
        status: 413,
        headers: { 'Cache-Control': NO_STORE },
        body: { error: 'PAYLOAD_TOO_LARGE', message: `Request body over ${policy.maxBodyBytes} bytes`, maxBytes: policy.maxBodyBytes },
      },
    };
  }

  const ip = clientIp(input.headers, input.socketAddress);
  const userId = policy.userLimits ? await sessionUserId(input.headers, env).catch(() => null) : null;
  const subjects = [{ key: `${policy.name}:ip:${ip}`, windows: policy.ipLimits }];
  if (userId && policy.userLimits) subjects.push({ key: `${policy.name}:u:${userId}`, windows: policy.userLimits });

  const limiter = deps.limiter ?? limiterFor(env);
  const decision = await limiter.check(subjects);
  if (!decision.allowed) return { ok: false, rejection: rateLimitedResponse(decision.retryAfterSec) };
  return { ok: true, ctx: { ip, userId, policy } };
}

function sendJson(res: VercelResponse, rejection: GuardRejection): void {
  for (const [k, v] of Object.entries(rejection.headers)) res.setHeader(k, v);
  res.status(rejection.status).json(rejection.body);
}

/** Cache-Control: público na CDN só em GET 2xx da rota que pede; erro e rota com usuário, `no-store`. */
function applyCachePolicy(res: VercelResponse, policy: ApiPolicy, method: string): void {
  const cacheable = Boolean(policy.publicCache) && (method === 'GET' || method === 'HEAD');
  res.setHeader('Cache-Control', cacheable ? publicCacheHeader(policy.publicCache!) : NO_STORE);
  if (!cacheable) return;
  const status = res.status.bind(res);
  res.status = (code: number) => {
    if (code < 200 || code >= 300) res.setHeader('Cache-Control', NO_STORE);
    return status(code);
  };
}

/**
 * Embrulha um handler da Vercel com os limites da rota. Nada aqui derruba a função: KV fora vira
 * rate limit em memória, erro do handler vira 500 em JSON.
 */
export function withApiGuard(policy: ApiPolicy, handler: GuardedHandler, deps: GuardDeps = {}) {
  return async function guarded(req: VercelRequest, res: VercelResponse): Promise<void> {
    const method = (req.method ?? 'GET').toUpperCase();
    try {
      const verdict = await evaluateGuard(
        policy,
        { method, headers: req.headers as HeaderBag, body: req.body, socketAddress: req.socket?.remoteAddress },
        deps,
      );
      if (!verdict.ok) {
        sendJson(res, verdict.rejection);
        return;
      }
      applyCachePolicy(res, policy, method);
      await handler(req, res, verdict.ctx);
    } catch (err) {
      logRouteError(`${method} /api/${policy.name}`, err);
      if (res.headersSent) return;
      sendJson(res, {
        status: 500,
        headers: { 'Cache-Control': NO_STORE },
        body: { error: 'Internal error', message: 'Unexpected server error' },
      });
    }
  };
}
