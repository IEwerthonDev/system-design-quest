import { randomBytes } from 'node:crypto';
import { computeShareStats, computeShareVerdict, isShareSlug, makeShareSlug, parseSharePublish, type SharedDesign, type ShareVerdict } from '@sdq/shared';
import { logRouteError } from '../observability/route-error-log';
import { layoutShareCard } from './card-layout';
import { renderCardPng, type CardAssets } from './card-png';
import { renderCardSvg } from './card-svg';
import { pagePath, renderNotFoundPage, renderSharePage } from './page';
import { contentHash, type ShareStore, type StoredShare } from './store';

/** O link é permanente: a CDN pode guardar a resposta de um slug que existe por um ano. */
export const IMMUTABLE = 'public, max-age=86400, s-maxage=31536000, immutable';
const SLUG_ATTEMPTS = 5;

export type ShareHttpResponse =
  | { status: number; kind: 'json'; headers: Record<string, string>; body: Record<string, unknown> }
  | { status: number; kind: 'html'; headers: Record<string, string>; body: string }
  | { status: number; kind: 'png'; headers: Record<string, string>; body: Uint8Array };

export interface ShareRequest {
  method?: string;
  query: Record<string, string | string[] | undefined>;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface ShareDeps {
  store: ShareStore;
  assets: () => CardAssets;
  env?: NodeJS.ProcessEnv;
  randomByte?: () => number;
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function json(status: number, body: Record<string, unknown>, headers: Record<string, string> = {}): ShareHttpResponse {
  return { status, kind: 'json', headers, body };
}

/**
 * Origem pública para as URLs absolutas das metas: `SHARE_PUBLIC_ORIGIN` quando definida; senão o
 * host da requisição (na Vercel é o domínio servido), sempre https fora de localhost.
 */
export function publicOrigin(headers: ShareRequest['headers'], env: NodeJS.ProcessEnv = process.env): string {
  const fixed = env.SHARE_PUBLIC_ORIGIN?.trim().replace(/\/+$/, '');
  if (fixed && /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(fixed)) return fixed;
  const host = (first(headers['x-forwarded-host']) ?? first(headers.host) ?? '').split(',')[0]!.trim();
  if (!/^[a-z0-9.-]+(:\d+)?$/i.test(host)) return 'https://systems-grimoire.vercel.app';
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
  return `${local ? 'http' : 'https'}://${host}`;
}

function defaultRandomByte(): () => number {
  let pool = randomBytes(0);
  let i = 0;
  return () => {
    if (i >= pool.length) {
      pool = randomBytes(64);
      i = 0;
    }
    return pool[i++]!;
  };
}

/**
 * Grava o desenho com o veredito determinístico do juiz (AD-135: calculado aqui, nunca vindo do cliente) e
 * devolve o slug; o mesmo desenho já publicado volta com o slug de antes.
 */
export async function publishDesign(design: SharedDesign, store: ShareStore, randomByte: () => number, now: Date = new Date()): Promise<string> {
  const hash = contentHash(design);
  const known = await store.slugForContent(hash);
  if (known && (await store.get(known))) return known;
  const verdict = computeShareVerdict(design.problemId, design.graph, now);
  const record: StoredShare = verdict ? { design, verdict } : { design };
  for (let attempt = 0; attempt < SLUG_ATTEMPTS; attempt += 1) {
    const slug = makeShareSlug(randomByte);
    if (await store.create(slug, record)) {
      await store.rememberContent(hash, slug);
      return slug;
    }
  }
  throw new Error('share slug collision');
}

function langOf(headers: ShareRequest['headers']): 'pt-BR' | 'en' {
  const accept = first(headers['accept-language'])?.toLowerCase() ?? '';
  return accept.startsWith('en') ? 'en' : 'pt-BR';
}

async function loadDesign(store: ShareStore, slug: string | undefined): Promise<StoredShare | null> {
  if (!isShareSlug(slug)) return null;
  return store.get(slug);
}

/**
 * O veredito gravado ao publicar; link de antes da AD-135 (sem veredito) calcula na hora, determinístico e sem IA.
 * Não grava de volta: o KV só aceita criar (`nx`), e recalcular sai igual.
 */
function verdictOf(record: StoredShare): ShareVerdict | null {
  return record.verdict ?? computeShareVerdict(record.design.problemId, record.design.graph, new Date());
}

/**
 * `POST /api/share` publica; `GET /api/share?slug=` devolve o desenho (JSON);
 * `?view=page` é o HTML de `/d/<slug>` e `?view=image` a prévia PNG 1200×630 (rewrites do vercel.json).
 */
export async function handleShareRequest(req: ShareRequest, deps: ShareDeps): Promise<ShareHttpResponse> {
  const method = (req.method ?? 'GET').toUpperCase();
  const origin = publicOrigin(req.headers, deps.env);
  if (method === 'POST') {
    const parsed = parseSharePublish(req.body);
    if (!parsed.ok) return json(400, { error: 'Invalid request', message: parsed.error });
    try {
      const slug = await publishDesign(parsed.design, deps.store, deps.randomByte ?? defaultRandomByte());
      return json(201, { slug, url: `${origin}${pagePath(slug)}` });
    } catch (err) {
      logRouteError('POST /api/share', err);
      return json(503, { error: 'Service unavailable', message: 'Share store unavailable' });
    }
  }

  const slug = first(req.query.slug);
  const view = first(req.query.view);
  let record: StoredShare | null;
  try {
    record = await loadDesign(deps.store, slug);
  } catch (err) {
    logRouteError('GET /api/share', err);
    return json(503, { error: 'Service unavailable', message: 'Share store unavailable' });
  }

  const design = record?.design ?? null;
  if (view === 'page') {
    if (!design) return { status: 404, kind: 'html', headers: { 'Content-Type': 'text/html; charset=utf-8' }, body: renderNotFoundPage(langOf(req.headers)) };
    return { status: 200, kind: 'html', headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': IMMUTABLE }, body: renderSharePage(design, slug!, origin) };
  }
  if (view === 'image') {
    if (!design) return json(404, { error: 'Not found', message: 'No design with this slug' });
    const host = origin.replace(/^https?:\/\//, '');
    const png = await renderCardPng(renderCardSvg(layoutShareCard(design, host)), deps.assets());
    return { status: 200, kind: 'png', headers: { 'Content-Type': 'image/png', 'Cache-Control': IMMUTABLE }, body: png };
  }
  if (!record || !design) return json(404, { error: 'Not found', message: 'No design with this slug' });
  const verdict = verdictOf(record);
  return json(200, { slug, design, stats: computeShareStats(design.graph), ...(verdict ? { verdict } : {}), url: `${origin}${pagePath(slug!)}` }, { 'Cache-Control': IMMUTABLE });
}
