import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { LlmClient } from '../judge/mock-llm-client';
import { checkRateLimit } from '../judge/rate-limit';
import { handleMentorRequest } from '../mentor/handle-mentor-request';

export interface MentorRouteOptions {
  env?: NodeJS.ProcessEnv;
  llmClient?: LlmClient;
}

export async function registerMentorRoutes(
  app: FastifyInstance,
  options: MentorRouteOptions = {},
): Promise<void> {
  const env = options.env ?? process.env;

  app.post('/api/mentor', async (request: FastifyRequest, reply: FastifyReply) => {
    const limit = checkRateLimit(request.ip, env);
    if (!limit.allowed) {
      return reply
        .code(429)
        .header('Retry-After', String(limit.retryAfterSec ?? 3600))
        .send({
          error: 'Rate limit exceeded',
          message: 'Too many mentor requests from this IP. Try again later.',
          retryAfterSec: limit.retryAfterSec,
        });
    }

    const result = await handleMentorRequest({
      body: request.body,
      ip: request.ip,
      env,
      llmClient: options.llmClient,
    });

    if (result.headers) {
      for (const [key, value] of Object.entries(result.headers)) {
        reply.header(key, value);
      }
    }

    return reply.code(result.status).send(result.body);
  });
}
