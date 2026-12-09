import { computeShareStats, computeShareVerdict, isShareSlug, parseSharePublish, parseShareVerdict, type ArchitectureGraph, type CanvasNote, type SharedDesign, type ShareStats, type ShareVerdict } from '@sdq/shared';
import { getLocale } from '../i18n/locale';

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface PublishInput {
  problemId: string;
  graph: ArchitectureGraph;
  title?: string;
  /** Notas do canvas (AD-126): o servidor valida com `parseCanvasNotes`. */
  notes?: CanvasNote[];
}

export type PublishResult = { ok: true; slug: string; url: string } | { ok: false; status: number };

export interface SharedDesignView {
  slug: string;
  design: SharedDesign;
  stats: ShareStats;
  /** Veredito determinístico do juiz (AD-135); null só se o problema não existir mais. */
  verdict: ShareVerdict | null;
}

export type FetchSharedResult = { status: 'ok'; view: SharedDesignView } | { status: 'missing' } | { status: 'error' };

/** `?d=<slug>` da página só-leitura; null sem o parâmetro, `invalid` quando não é um slug. */
export function readSharedSlug(search: string): string | null | 'invalid' {
  const raw = new URLSearchParams(search).get('d');
  if (raw === null) return null;
  return isShareSlug(raw) ? raw : 'invalid';
}

/** Publica o desenho e devolve o link curto `/d/<slug>`. Qualquer falha vira `{ ok: false }` (o botão cai no link por hash). */
export async function publishShortLink(input: PublishInput, fetchImpl: FetchLike = fetch): Promise<PublishResult> {
  const lang = getLocale() === 'en' ? 'en' : 'pt-BR';
  const body = { v: 1, problemId: input.problemId, graph: input.graph, lang, ...(input.title ? { title: input.title } : {}), ...(input.notes != null ? { notes: input.notes } : {}) };
  try {
    const res = await fetchImpl('/api/share', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) return { ok: false, status: res.status };
    const data = (await res.json()) as { slug?: unknown; url?: unknown };
    if (!isShareSlug(data.slug)) return { ok: false, status: 502 };
    const url = typeof data.url === 'string' && /^https?:\/\//.test(data.url) ? data.url : `${location.origin}/d/${data.slug}`;
    return { ok: true, slug: data.slug, url };
  } catch {
    return { ok: false, status: 0 };
  }
}

export async function fetchSharedDesign(slug: string, fetchImpl: FetchLike = fetch): Promise<FetchSharedResult> {
  try {
    const res = await fetchImpl(`/api/share?slug=${encodeURIComponent(slug)}`);
    if (res.status === 404) return { status: 'missing' };
    if (!res.ok) return { status: 'error' };
    const data = (await res.json()) as { design?: unknown; verdict?: unknown };
    const parsed = parseSharePublish(data.design);
    if (!parsed.ok) return { status: 'error' };
    const { design } = parsed;
    /* resposta sem veredito (cache de antes da AD-135): o mesmo cálculo determinístico, aqui, sem IA */
    const verdict = parseShareVerdict(data.verdict, design.graph) ?? computeShareVerdict(design.problemId, design.graph, new Date());
    return { status: 'ok', view: { slug, design, stats: computeShareStats(design.graph), verdict } };
  } catch {
    return { status: 'error' };
  }
}
