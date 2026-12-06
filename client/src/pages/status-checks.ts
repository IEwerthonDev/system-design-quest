import { STATUS_COPY, type PageLocale } from './copy';
import { STATUS_ROWS } from './render';

export type RowId = (typeof STATUS_ROWS)[number];
export type RowState = 'ok' | 'warn' | 'down' | 'off';
type ValueKey = keyof (typeof STATUS_COPY)['en'];

export interface StatusRow {
  id: RowId;
  state: RowState;
  value: ValueKey;
}

export interface StatusResult {
  rows: StatusRow[];
  allOk: boolean;
}

interface HealthBody {
  status?: string;
  checks?: { kv?: string; auth?: string; judge?: string };
}

export const HEALTH_URL = '/api/health';
/** Ranking do Ultimato do dia (AD-058); a rota antiga do ranking por tempo só devolve 410. */
export function rankingProbeUrl(now: Date): string {
  return `/api/rogue?board=daily&date=${now.toISOString().slice(0, 10)}`;
}

function fromCheck(id: RowId, raw: string | undefined): StatusRow {
  if (raw === 'ok') return { id, state: 'ok', value: 'ok' };
  if (raw === 'not_configured') return { id, state: 'off', value: 'off' };
  return { id, state: 'down', value: 'down' };
}

async function probe(fetchFn: typeof fetch, url: string): Promise<Response | null> {
  try {
    return await fetchFn(url, { headers: { accept: 'application/json' }, cache: 'no-store' });
  } catch {
    return null;
  }
}

/** Uma checagem de saúde + uma leitura do ranking; 429 conta como "instável", não como fora do ar. */
export async function runStatusChecks(fetchFn: typeof fetch = fetch, now: Date = new Date()): Promise<StatusResult> {
  const [health, board] = await Promise.all([probe(fetchFn, HEALTH_URL), probe(fetchFn, rankingProbeUrl(now))]);
  const rows: StatusRow[] = [];

  let body: HealthBody | null = null;
  if (health?.ok) body = (await health.json().catch(() => null)) as HealthBody | null;
  if (health?.status === 429) {
    rows.push({ id: 'api', state: 'warn', value: 'busy' });
  } else if (!body) {
    rows.push({ id: 'api', state: 'down', value: 'down' });
  } else {
    rows.push({ id: 'api', state: body.status === 'ok' ? 'ok' : 'warn', value: body.status === 'ok' ? 'ok' : 'degraded' });
  }

  if (body?.checks) {
    rows.push(fromCheck('kv', body.checks.kv), fromCheck('auth', body.checks.auth));
    rows.push(
      body.checks.judge === 'ai'
        ? { id: 'judge', state: 'ok', value: 'judgeAi' }
        : { id: 'judge', state: 'ok', value: 'judgeLocal' },
    );
  } else {
    rows.push({ id: 'kv', state: 'down', value: 'down' }, { id: 'auth', state: 'down', value: 'down' }, { id: 'judge', state: 'down', value: 'down' });
  }

  if (board?.status === 429) rows.push({ id: 'leaderboard', state: 'warn', value: 'busy' });
  else rows.push(board?.ok ? { id: 'leaderboard', state: 'ok', value: 'ok' } : { id: 'leaderboard', state: 'down', value: 'down' });

  return { rows, allOk: rows.every((r) => r.state === 'ok' || r.state === 'off') };
}

export function statusText(locale: PageLocale, key: ValueKey): string {
  return STATUS_COPY[locale][key];
}
