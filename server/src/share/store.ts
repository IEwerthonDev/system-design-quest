import { createHash } from 'node:crypto';
import { createClient } from '@vercel/kv';
import { parseSharePublish, parseShareVerdict, type SharedDesign, type ShareVerdict } from '@sdq/shared';

/** O que o KV guarda por slug: o desenho e, desde a AD-135, o veredito calculado ao publicar. */
export interface StoredShare {
  design: SharedDesign;
  verdict?: ShareVerdict;
}

/** Desenho e veredito vêm juntos no mesmo objeto do KV; o veredito é conferido à parte (não conta no teto do desenho). */
export function readStoredShare(raw: unknown): StoredShare | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { verdict, ...rest } = raw as Record<string, unknown>;
  const parsed = parseSharePublish(rest);
  if (!parsed.ok) return null;
  const v = verdict === undefined ? null : parseShareVerdict(verdict, parsed.design.graph);
  return v ? { design: parsed.design, verdict: v } : { design: parsed.design };
}

/** Onde os desenhos publicados ficam, sem prazo (link permanente). */
export interface ShareStore {
  get(slug: string): Promise<StoredShare | null>;
  /** Grava só se o slug ainda não existe; false = colisão. */
  create(slug: string, record: StoredShare): Promise<boolean>;
  slugForContent(hash: string): Promise<string | null>;
  rememberContent(hash: string, slug: string): Promise<void>;
}

export const SHARE_KEY = (slug: string): string => `share:d:${slug}`;
export const SHARE_CONTENT_KEY = (hash: string): string => `share:h:${hash}`;

/** Impressão digital do desenho: o mesmo desenho publicado de novo devolve o mesmo slug. */
export function contentHash(design: SharedDesign): string {
  return createHash('sha256').update(JSON.stringify(design)).digest('base64url');
}

/** Formato no KV: o desenho de sempre (links antigos continuam iguais) com `verdict` ao lado. */
function toKvValue(record: StoredShare): Record<string, unknown> {
  return record.verdict ? { ...record.design, verdict: record.verdict } : { ...record.design };
}

export class InMemoryShareStore implements ShareStore {
  /** O que estaria no KV (desenho com o veredito ao lado), para os testes lerem como o KV leria. */
  readonly raw = new Map<string, unknown>();
  readonly contents = new Map<string, string>();

  async get(slug: string): Promise<StoredShare | null> {
    return readStoredShare(this.raw.get(slug));
  }

  async create(slug: string, record: StoredShare): Promise<boolean> {
    if (this.raw.has(slug)) return false;
    this.raw.set(slug, toKvValue(record));
    return true;
  }

  async slugForContent(hash: string): Promise<string | null> {
    return this.contents.get(hash) ?? null;
  }

  async rememberContent(hash: string, slug: string): Promise<void> {
    this.contents.set(hash, slug);
  }
}

/** Os comandos do KV que o compartilhamento usa (1 comando do Upstash cada). */
export interface ShareKvClient {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, opts?: { nx?: boolean }): Promise<unknown>;
}

export class KvShareStore implements ShareStore {
  constructor(private readonly kv: ShareKvClient) {}

  async get(slug: string): Promise<StoredShare | null> {
    return readStoredShare(await this.kv.get<unknown>(SHARE_KEY(slug)));
  }

  async create(slug: string, record: StoredShare): Promise<boolean> {
    const set = await this.kv.set(SHARE_KEY(slug), toKvValue(record), { nx: true });
    return set != null;
  }

  async slugForContent(hash: string): Promise<string | null> {
    const slug = await this.kv.get<unknown>(SHARE_CONTENT_KEY(hash));
    return typeof slug === 'string' ? slug : null;
  }

  async rememberContent(hash: string, slug: string): Promise<void> {
    await this.kv.set(SHARE_CONTENT_KEY(hash), slug);
  }
}

export function createKvShareStore(env: NodeJS.ProcessEnv = process.env): KvShareStore {
  const url = env.KV_REST_API_URL?.trim();
  const token = env.KV_REST_API_TOKEN?.trim();
  if (!url || !token) throw new Error('Vercel KV is not configured: set KV_REST_API_URL and KV_REST_API_TOKEN');
  return new KvShareStore(createClient({ url, token }) as unknown as ShareKvClient);
}
