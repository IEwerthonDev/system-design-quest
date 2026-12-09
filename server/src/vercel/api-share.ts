import type { VercelRequest, VercelResponse } from '@vercel/node';
import { logRouteError } from '../observability/route-error-log';
import { API_POLICIES } from '../platform/policies';
import { withApiGuard, type GuardDeps } from '../platform/request-guard';
import { CARD_ASSETS } from '../share/card-assets';
import type { CardAssets } from '../share/card-png';
import { handleShareRequest } from '../share/http';
import { createKvShareStore, type ShareStore } from '../share/store';

export const config = {
  maxDuration: 15,
};

export interface ShareRouteDeps extends GuardDeps {
  store?: ShareStore;
  assets?: () => CardAssets;
  randomByte?: () => number;
}

/**
 * Uma função para o link curto (AD-125): POST publica (20 por IP e dia), GET devolve o desenho,
 * a página de `/d/<slug>` com as metas e a prévia PNG (rewrites no vercel.json).
 */
export function createShareRoute(deps: ShareRouteDeps = {}) {
  let store = deps.store ?? null;
  const handler = async (req: VercelRequest, res: VercelResponse): Promise<void> => {
    try {
      store ??= createKvShareStore(deps.env ?? process.env);
    } catch (err) {
      logRouteError('share kv', err);
      res.setHeader('Cache-Control', 'no-store');
      res.status(503).json({ error: 'Service unavailable', message: 'Share store unavailable' });
      return;
    }
    const result = await handleShareRequest(
      {
        method: req.method,
        query: req.query as Record<string, string | string[] | undefined>,
        headers: req.headers as Record<string, string | string[] | undefined>,
        body: req.body,
      },
      { store, assets: deps.assets ?? (() => CARD_ASSETS), env: deps.env, randomByte: deps.randomByte },
    );
    res.status(result.status);
    for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);
    if (result.kind === 'json') res.json(result.body);
    else if (result.kind === 'png') res.send(Buffer.from(result.body));
    else res.send(result.body);
  };
  const guard = { env: deps.env, limiter: deps.limiter };
  const publish = withApiGuard(API_POLICIES.sharePublish, handler, guard);
  const read = withApiGuard(API_POLICIES.shareRead, handler, guard);
  return function guardedShare(req: VercelRequest, res: VercelResponse): Promise<void> {
    return (req.method ?? 'GET').toUpperCase() === 'POST' ? publish(req, res) : read(req, res);
  };
}

export default createShareRoute();
