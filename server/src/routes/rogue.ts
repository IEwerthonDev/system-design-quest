import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AuthService } from '../auth/service';
import { handleRogueRequest, ROGUE_BODY_LIMIT } from '../rogue/http';
import { createRogueService } from '../rogue/service';
import { InMemoryRogueStore, type RogueStore } from '../rogue/store';

export interface RogueRouteOptions {
  env?: NodeJS.ProcessEnv;
  store?: RogueStore;
  authService?: AuthService;
}

/** Local/dev mirror of the Hobby `/api/rogue` route (in-memory unless a store is injected). */
export async function registerRogueRoutes(app: FastifyInstance, options: RogueRouteOptions = {}): Promise<void> {
  const service = createRogueService(options.store ?? new InMemoryRogueStore());
  const handle = async (request: FastifyRequest, reply: FastifyReply) => {
    const result = await handleRogueRequest({
      method: request.method,
      query: request.query as Record<string, string | string[] | undefined>,
      headers: request.headers as Record<string, string | string[] | undefined>,
      body: request.body,
      service,
      authService: options.authService,
      env: options.env,
    });
    for (const [k, v] of Object.entries(result.headers ?? {})) reply.header(k, v);
    return reply.code(result.status).send(result.body);
  };
  app.get('/api/rogue', handle);
  app.post('/api/rogue', { bodyLimit: ROGUE_BODY_LIMIT * 2 }, handle);
}
