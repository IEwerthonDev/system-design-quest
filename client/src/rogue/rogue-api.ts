import type { RunLog, RunResult, RunState } from '@sdq/shared';

export interface RogueApiOptions {
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

export type RogueSubmitResult =
  | { status: 'verified'; score: number; result: RunResult; official: boolean; rank: number | null }
  | { status: 'unauthenticated' }
  | { status: 'tooLarge' }
  | { status: 'rejected'; code: string; index?: number }
  | { status: 'rateLimited'; retryAfterSec: number }
  | { status: 'unavailable' }
  | { status: 'network' };

export interface RogueBoardEntry {
  nickname: string;
  score: number;
  result: RunResult;
  rounds: number;
  wounded: number;
  createdAt: string;
}

export type RogueBoardQuery = { board: 'daily'; date: string } | { board: 'seed'; seed: number; rules: string };

export type RogueBoardResult = { ok: true; entries: RogueBoardEntry[] } | { ok: false; status: 'unavailable' | 'network' };

function baseUrl(options: RogueApiOptions): string {
  if (options.baseUrl !== undefined) return options.baseUrl;
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) return import.meta.env.VITE_API_URL;
  return '';
}

async function json(res: Response): Promise<Record<string, unknown>> {
  try {
    const body = (await res.json()) as unknown;
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const RESULTS = new Set(['victory', 'cashout', 'broken']);

/** POST /api/rogue with the command log only; the server replays it and answers with its own score (AD-058). */
export async function submitRogueRun(log: RunLog, options: RogueApiOptions = {}): Promise<RogueSubmitResult> {
  const fetchFn = options.fetchFn ?? fetch;
  let res: Response;
  try {
    res = await fetchFn(`${baseUrl(options)}/api/rogue`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(log),
    });
  } catch {
    return { status: 'network' };
  }
  const body = await json(res);
  if (res.status === 200 && typeof body.score === 'number' && RESULTS.has(body.result as string)) {
    return {
      status: 'verified',
      score: body.score,
      result: body.result as RunResult,
      official: body.official === true,
      rank: typeof body.rank === 'number' ? body.rank : null,
    };
  }
  if (res.status === 401) return { status: 'unauthenticated' };
  if (res.status === 413) return { status: 'tooLarge' };
  if (res.status === 422) return { status: 'rejected', code: typeof body.code === 'string' ? body.code : 'UNKNOWN', ...(typeof body.index === 'number' ? { index: body.index } : {}) };
  if (res.status === 429) {
    const header = Number(res.headers.get('retry-after'));
    const fromBody = typeof body.retryAfterSec === 'number' ? body.retryAfterSec : NaN;
    const retryAfterSec = Number.isFinite(header) && header > 0 ? header : Number.isFinite(fromBody) && fromBody > 0 ? fromBody : 3600;
    return { status: 'rateLimited', retryAfterSec };
  }
  if (res.status === 503) return { status: 'unavailable' };
  return { status: 'network' };
}

function isEntry(e: unknown): e is RogueBoardEntry {
  const x = e as Record<string, unknown>;
  return !!x && typeof x.nickname === 'string' && typeof x.score === 'number' && RESULTS.has(x.result as string) && typeof x.rounds === 'number' && typeof x.wounded === 'number';
}

/** GET /api/rogue?board=daily&date=… | ?board=seed&seed=…&rules=… */
export async function fetchRogueBoard(query: RogueBoardQuery, options: RogueApiOptions = {}): Promise<RogueBoardResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const params = query.board === 'daily' ? `board=daily&date=${encodeURIComponent(query.date)}` : `board=seed&seed=${query.seed}&rules=${encodeURIComponent(query.rules)}`;
  let res: Response;
  try {
    res = await fetchFn(`${baseUrl(options)}/api/rogue?${params}`, { method: 'GET' });
  } catch {
    return { ok: false, status: 'network' };
  }
  if (!res.ok) return { ok: false, status: res.status === 503 ? 'unavailable' : 'network' };
  const body = await json(res);
  const entries = Array.isArray(body.entries) ? body.entries.filter(isEntry) : [];
  return { ok: true, entries };
}

/** The board a finished run belongs to: the day's for the Ultimato do dia, the seed's otherwise. */
export function boardQueryFor(state: Pick<RunState, 'mode' | 'dailyDate' | 'seed' | 'rules'>): RogueBoardQuery {
  return state.mode === 'daily' && state.dailyDate ? { board: 'daily', date: state.dailyDate } : { board: 'seed', seed: state.seed, rules: state.rules };
}

/** Link that opens the same seed: `/play?ultimato=<seed>&rules=<id>` (free) or `/play?ultimato=daily&date=…`. */
export function rogueSeedLink(origin: string, state: Pick<RunState, 'mode' | 'dailyDate' | 'seed' | 'rules'>): string {
  const base = origin.replace(/\/+$/, '');
  if (state.mode === 'daily' && state.dailyDate) return `${base}/play?ultimato=daily&date=${state.dailyDate}`;
  return `${base}/play?ultimato=${state.seed}&rules=${state.rules}`;
}

export interface RogueApi {
  submit(log: RunLog): Promise<RogueSubmitResult>;
  board(query: RogueBoardQuery): Promise<RogueBoardResult>;
}

export function createRogueApi(options: RogueApiOptions = {}): RogueApi {
  return { submit: (log) => submitRogueRun(log, options), board: (query) => fetchRogueBoard(query, options) };
}
