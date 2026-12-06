/**
 * Teste de carga contra o harness LOCAL (tools/load/harness.ts). Recusa qualquer alvo que não seja
 * localhost. Uso: npx tsx --tsconfig server/tsconfig.app.json tools/load/run.ts [cenario|todos]
 * Env: LOAD_TARGET (http://127.0.0.1:4390), LOAD_DURATION (s, padrão 10).
 */
import autocannon from 'autocannon';
import { getGoldenGraph, URL_SHORTENER_ID } from '@sdq/shared';

const target = (process.env.LOAD_TARGET ?? 'http://127.0.0.1:4390').replace(/\/$/, '');
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(target)) {
  console.error(`Alvo recusado: ${target}. Este script só roda contra o harness local.`);
  process.exit(1);
}
const duration = Number(process.env.LOAD_DURATION ?? 10);

const judgeBody = JSON.stringify({
  problemId: URL_SHORTENER_ID,
  requirements: { functional: ['Encurtar URL', 'Redirecionar'], nonFunctional: ['p99 < 100 ms'] },
  graph: getGoldenGraph('good'),
  mode: 'study',
  locale: 'pt-BR',
});
const mentorBody = JSON.stringify({ action: 'bottlenecks', graph: getGoldenGraph('medium'), locale: 'pt-BR' });

let ipSeq = 0;
const rotatingIp = () => `10.${(ipSeq >> 16) & 255}.${(ipSeq >> 8) & 255}.${ipSeq++ & 255}`;

interface Scenario {
  title: string;
  connections: number;
  requests: autocannon.Request[];
  /** IP diferente por requisição (muita gente) ou um IP só (um abusador). */
  ipPerRequest: boolean;
}

const json = { 'content-type': 'application/json' };
const SCENARIOS: Record<string, Scenario> = {
  saude: { title: 'GET /api/health, 200 conexões, IPs variados (pico na página /status)', connections: 200, ipPerRequest: true, requests: [{ method: 'GET', path: '/api/health' }] },
  'juiz-abuso': { title: 'POST /api/judge de um IP só, 20 conexões (alguém martelando o juiz)', connections: 20, ipPerRequest: false, requests: [{ method: 'POST', path: '/api/judge', headers: json, body: judgeBody }] },
  'juiz-pico': { title: 'POST /api/judge, 100 conexões, IPs variados, IA com 1,5 s (lançamento)', connections: 100, ipPerRequest: true, requests: [{ method: 'POST', path: '/api/judge', headers: json, body: judgeBody }] },
  mentor: { title: 'POST /api/mentor, 100 conexões, IPs variados, IA com 1,5 s', connections: 100, ipPerRequest: true, requests: [{ method: 'POST', path: '/api/mentor', headers: json, body: mentorBody }] },
  payload: { title: 'POST /api/judge com 1 MB (acima do limite de 256 KB)', connections: 10, ipPerRequest: true, requests: [{ method: 'POST', path: '/api/judge', headers: json, body: JSON.stringify({ junk: 'x'.repeat(1024 * 1024) }) }] },
};

async function kvCommands(): Promise<number> {
  try {
    const r = (await (await fetch(`${target}/__stats`)).json()) as { kv: { commands: number } };
    return r.kv.commands;
  } catch {
    return Number.NaN;
  }
}

async function run(name: string, s: Scenario): Promise<void> {
  const before = await kvCommands();
  const fixedIp = rotatingIp();
  const result = await autocannon({
    url: target,
    connections: s.connections,
    duration,
    requests: s.requests.map((r) => ({
      ...r,
      setupRequest: (req: autocannon.Request) => ({
        ...req,
        headers: { ...(req.headers ?? {}), 'x-forwarded-for': s.ipPerRequest ? rotatingIp() : fixedIp },
      }),
    })),
  });
  const after = await kvCommands();
  const codes = Object.fromEntries(
    Object.entries(result.statusCodeStats ?? {}).map(([code, v]) => [code, (v as { count: number }).count]),
  );
  const total = result.requests.total;
  console.log(
    JSON.stringify({
      cenario: name,
      descricao: s.title,
      requisicoes: total,
      rps: Math.round(result.requests.average),
      latenciaMs: { p50: result.latency.p50, p99: result.latency.p99, max: result.latency.max },
      status: codes,
      erros: result.errors,
      timeouts: result.timeouts,
      comandosKv: after - before,
      comandosKvPorRequisicao: total ? Number(((after - before) / total).toFixed(2)) : 0,
    }),
  );
}

async function main(): Promise<void> {
  const pick = process.argv[2] ?? 'todos';
  const names = pick === 'todos' ? Object.keys(SCENARIOS) : [pick];
  for (const name of names) {
    const s = SCENARIOS[name];
    if (!s) throw new Error(`cenário desconhecido: ${name} (${Object.keys(SCENARIOS).join(', ')})`);
    await run(name, s);
  }
}

void main();
