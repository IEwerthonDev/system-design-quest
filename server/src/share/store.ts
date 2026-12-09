import { createHash } from 'node:crypto';
import { createClient } from '@vercel/kv';
import { isSharedDesign, type SharedDesign } from '@sdq/shared';

/** Onde os desenhos publicados ficam, sem prazo (link permanente). */
export interface ShareStore {
  get(slug: string): Promise<SharedDesign | null>;
  /** Grava só se o slug ainda não existe; false = colisão. */
  create(slug: string, design: SharedDesign): Promise<boolean>;
  slugForContent(hash: string): Promise<string | null>;
  rememberContent(hash: string, slug: string): Promise<void>;
}

export const SHARE_KEY = (slug: string): string => `share:d:${slug}`;
export const SHARE_CONTENT_KEY = (hash: string): string => `share:h:${hash}`;

/** Impressão digital do desenho: o mesmo desenho publicado de novo devolve o mesmo slug. */
export function contentHash(design: SharedDesign): string {
  return createHash('sha256').update(JSON.stringify(design)).digest('base64url');
}

export class InMemoryShareStore implements ShareStore {
  readonly designs = new Map<string, SharedDesign>();
  readonly contents = new Map<string, string>();

  async get(slug: string): Promise<SharedDesign | null> {
    return this.designs.get(slug) ?? null;
  }

  async create(slug: string, design: SharedDesign): Promise<boolean> {
    if (this.designs.has(slug)) return false;
    this.designs.set(slug, design);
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

  async get(slug: string): Promise<SharedDesign | null> {
    const raw = await this.kv.get<unknown>(SHARE_KEY(slug));
    return isSharedDesign(raw) ? raw : null;
  }

  async create(slug: string, design: SharedDesign): Promise<boolean> {
    const set = await this.kv.set(SHARE_KEY(slug), design, { nx: true });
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
