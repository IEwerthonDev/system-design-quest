import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { SHARE_PUBLISH_MAX_BYTES } from '@sdq/shared';
import type { CardAssets } from '../share/card-png';
import { handleShareRequest } from '../share/http';
import { OG_IMAGE_VERSION } from '../share/page';
import { InMemoryShareStore, type ShareStore } from '../share/store';

export interface ShareRouteOptions {
  env?: NodeJS.ProcessEnv;
  store?: ShareStore;
}

const FONTS = ['grenze-gotisch-v20-latin.ttf', 'alegreya-sans-v28-latin-500.ttf', 'jetbrains-mono-v24-latin.ttf'];

/** No dev o wasm e as fontes vêm do disco (o bundle da Vercel os embute). */
function diskAssets(): CardAssets {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const require = createRequire(import.meta.url);
  const fonts = path.resolve(here, '../../assets/fonts');
  return {
    wasm: readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm')),
    fonts: FONTS.map((f) => readFileSync(path.join(fonts, f))),
  };
}

/** Espelho local de `/api/share` e de `/d/<slug>` (AD-125), em memória salvo store injetado. */
export async function registerShareRoutes(app: FastifyInstance, options: ShareRouteOptions = {}): Promise<void> {
  const store = options.store ?? new InMemoryShareStore();
  let assets: CardAssets | null = null;
  const deps = { store, env: options.env, assets: () => (assets ??= diskAssets()) };
  const reply = (res: FastifyReply, result: Awaited<ReturnType<typeof handleShareRequest>>) => {
    for (const [k, v] of Object.entries(result.headers)) res.header(k, v);
    return res.code(result.status).send(result.kind === 'png' ? Buffer.from(result.body) : result.body);
  };
  const handle = async (request: FastifyRequest, res: FastifyReply) =>
    reply(
      res,
      await handleShareRequest(
        { method: request.method, query: request.query as Record<string, string>, headers: request.headers as Record<string, string>, body: request.body },
        deps,
      ),
    );
  app.get('/api/share', handle);
  app.post('/api/share', { bodyLimit: SHARE_PUBLISH_MAX_BYTES * 2 }, handle);
  app.get('/d/:slug', async (request: FastifyRequest<{ Params: { slug: string } }>, res: FastifyReply) =>
    reply(res, await handleShareRequest({ method: 'GET', query: { slug: request.params.slug, view: 'page' }, headers: request.headers as Record<string, string> }, deps)),
  );
  const image = async (request: FastifyRequest<{ Params: { slug: string } }>, res: FastifyReply) =>
    reply(res, await handleShareRequest({ method: 'GET', query: { slug: request.params.slug, view: 'image' }, headers: request.headers as Record<string, string> }, deps));
  /* a URL das metas é versionada (AD-143); a antiga segue servindo */
  app.get(`/d/:slug/og-v${OG_IMAGE_VERSION}.png`, image);
  app.get('/d/:slug/og.png', image);
}
