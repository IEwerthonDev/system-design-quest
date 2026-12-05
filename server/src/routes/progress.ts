import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { handleProgressRequest, PROGRESS_BODY_LIMIT } from '../progress/service';
import { InMemoryProgressStore, type ProgressStore } from '../progress/store';
import type { AuthService } from '../auth/service';

export interface ProgressRouteOptions {
  env?: NodeJS.ProcessEnv;
  store?: ProgressStore;
  authService?: AuthService;
}

/** Local/dev mirror of the Hobby `/api/progress` route (in-memory unless a store is injected). */
export async function registerProgressRoutes(app: FastifyInstance, options: ProgressRouteOptions = {}): Promise<void> {
  const store = options.store ?? new InMemoryProgressStore();
  const handle = async (request: FastifyRequest, reply: FastifyReply) => {
    const result = await handleProgressRequest({
      method: request.method,
      headers: request.headers as Record<string, string | string[] | undefined>,
      body: request.body,
      store,
      authService: options.authService,
      env: options.env,
    });
    return reply.code(result.status).send(result.body);
  };
  app.get('/api/progress', handle);
  app.put('/api/progress', { bodyLimit: PROGRESS_BODY_LIMIT * 2 }, handle);
}
