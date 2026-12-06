/**
 * Roda as funções de api/ (o mesmo código que o esbuild empacota) num servidor Node local, com um
 * Upstash falso (REST, conta comandos) e uma IA falsa (OpenAI-compatível, com atraso). NUNCA aponta
 * para produção. Uso: npx tsx --tsconfig server/tsconfig.app.json tools/load/harness.ts
 * Env: HARNESS_PORT (4390), LLM_FAKE_DELAY_MS (1500), HARNESS_NO_KV=1 (sem KV), HARNESS_NO_LLM=1 (juiz estrutural).
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

type Handler = (req: unknown, res: unknown) => Promise<void> | void;

const kvStore = new Map<string, number>();
const kvStats = { commands: 0, byName: {} as Record<string, number> };

function runKv(cmd: unknown[]): unknown {
  const [rawName, key] = cmd as [string, string];
  const name = rawName.toLowerCase();
  kvStats.commands += 1;
  kvStats.byName[name] = (kvStats.byName[name] ?? 0) + 1;
  switch (name) {
    case 'ping':
      return 'PONG';
    case 'incr':
      kvStore.set(key, (kvStore.get(key) ?? 0) + 1);
      return kvStore.get(key);
    case 'decr':
      kvStore.set(key, (kvStore.get(key) ?? 0) - 1);
      return kvStore.get(key);
    case 'expire':
      return 1;
    default:
      throw new Error(`fake KV: ${name} não implementado`);
  }
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

function listen(server: ReturnType<typeof createServer>, port = 0): Promise<number> {
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)));
}

async function startFakeKv(): Promise<string> {
  const server = createServer(async (req, res) => {
    const body = JSON.parse((await readBody(req)) || '[]') as unknown[];
    const pipeline = req.url?.includes('pipeline') || req.url?.includes('multi-exec');
    const reply = (cmd: unknown[]) => {
      try {
        return { result: runKv(cmd) };
      } catch (err) {
        return { error: (err as Error).message };
      }
    };
    const out = pipeline ? (body as unknown[][]).map(reply) : reply(body);
    res.setHeader('content-type', 'application/json');
    res.statusCode = !pipeline && 'error' in (out as object) ? 400 : 200;
    res.end(JSON.stringify(out));
  });
  return `http://127.0.0.1:${await listen(server)}`;
}

async function startFakeLlm(delayMs: number): Promise<string> {
  const server = createServer(async (req, res) => {
    await readBody(req);
    await new Promise((r) => setTimeout(r, delayMs));
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ score: 70, strengths: [], criticalIssues: [], improvements: [], requirementCoverage: [], rationale: 'fake' }) } }] }));
  });
  return `http://127.0.0.1:${await listen(server)}/v1`;
}

function adapt(req: IncomingMessage, res: ServerResponse, query: Record<string, string>, body: unknown): [unknown, unknown] {
  const vreq = Object.assign(req, { query, body });
  const vres = Object.assign(res, {
    status(code: number) {
      res.statusCode = code;
      return vres;
    },
    json(payload: unknown) {
      if (!res.getHeader('content-type')) res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(payload));
      return vres;
    },
  });
  return [vreq, vres];
}

async function main(): Promise<void> {
  const env = process.env;
  env.NODE_ENV = 'production';
  env.AUTH_SECRET ??= 'harness-secret-harness-secret-0000';
  if (env.HARNESS_NO_KV !== '1') {
    env.KV_REST_API_URL = await startFakeKv();
    env.KV_REST_API_TOKEN = 'fake';
  }
  if (env.HARNESS_NO_LLM !== '1') {
    env.LLM_API_KEY = 'fake';
    env.LLM_BASE_URL = await startFakeLlm(Number(env.LLM_FAKE_DELAY_MS ?? 1500));
  }

  const load = async (name: string): Promise<Handler> =>
    ((await import(`../../server/src/vercel/api-${name}.ts`)) as { default: Handler }).default;
  const routes: Record<string, Handler> = {
    judge: await load('judge'),
    mentor: await load('mentor'),
    auth: await load('auth'),
    leaderboard: await load('leaderboard'),
    progress: await load('progress'),
    sessions: await load('sessions'),
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    if (url.pathname === '/__stats') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ kv: kvStats }));
      return;
    }
    const query: Record<string, string> = Object.fromEntries(url.searchParams);
    const parts = url.pathname.split('/').filter(Boolean);
    let fn = parts[1];
    if (fn === 'health') {
      fn = 'auth';
      query.action = 'health';
    } else if (fn === 'auth' && parts[2]) query.action = parts[2];
    else if (fn === 'leaderboard' && parts[2]) query.problemId = parts[2];
    else if (fn === 'sessions' && parts[2]) query.id = parts[2];
    const handler = fn ? routes[fn] : undefined;
    if (parts[0] !== 'api' || !handler) {
      res.statusCode = 404;
      res.end('{}');
      return;
    }
    const raw = await readBody(req);
    let body: unknown = raw;
    if (raw && String(req.headers['content-type']).includes('json')) {
      try {
        body = JSON.parse(raw);
      } catch {
        res.statusCode = 400;
        res.end('{"error":"Invalid JSON"}');
        return;
      }
    }
    const [vreq, vres] = adapt(req, res, query, body);
    await handler(vreq, vres);
  });
  const port = await listen(server, Number(env.HARNESS_PORT ?? 4390));
  console.log(JSON.stringify({ harness: `http://127.0.0.1:${port}`, kv: env.KV_REST_API_URL ?? null, llm: env.LLM_BASE_URL ?? null }));
}

void main();
