import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { AuthService } from '../auth/service';
import { API_POLICIES } from '../platform/policies';
import { withApiGuard, type GuardDeps } from '../platform/request-guard';
import { handleRogueRequest } from '../rogue/http';
import type { RogueService } from '../rogue/service';

export const config = {
  maxDuration: 30,
};

export interface RogueRouteDeps extends GuardDeps {
  service?: RogueService;
  authService?: AuthService;
}

/** POST com o limite de envios por usuário (AD-058); GET público com cache curto na CDN. */
export function createRogueRoute(deps: RogueRouteDeps = {}) {
  const handler = async (req: VercelRequest, res: VercelResponse): Promise<void> => {
    const result = await handleRogueRequest({
      method: req.method,
      query: req.query as Record<string, string | string[] | undefined>,
      headers: req.headers as Record<string, string | string[] | undefined>,
      body: req.body,
      env: deps.env ?? process.env,
      service: deps.service,
      authService: deps.authService,
    });
    for (const [k, v] of Object.entries(result.headers ?? {})) res.setHeader(k, v);
    res.status(result.status).json(result.body);
  };
  const guard = { env: deps.env, limiter: deps.limiter };
  const submit = withApiGuard(API_POLICIES.rogueSubmit, handler, guard);
  const read = withApiGuard(API_POLICIES.rogueRead, handler, guard);
  return function guardedRogue(req: VercelRequest, res: VercelResponse): Promise<void> {
    return (req.method ?? 'GET').toUpperCase() === 'POST' ? submit(req, res) : read(req, res);
  };
}

export default createRogueRoute();
