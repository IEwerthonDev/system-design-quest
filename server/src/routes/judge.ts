import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  createJudgeLlmClient,
  handleJudgeRequest,
} from '../judge/handle-judge-request';
import type { LlmClient } from '../judge/mock-llm-client';
import { checkRateLimit } from '../judge/rate-limit';

export { parseJudgeRequestBody } from './judge-parse';
export { createJudgeLlmClient };

export interface JudgeRouteOptions {
  env?: NodeJS.ProcessEnv;
  llmClient?: LlmClient;
}

export async function registerJudgeRoutes(
  app: FastifyInstance,
  options: JudgeRouteOptions = {},
): Promise<void> {
  const env = options.env ?? process.env;

  app.post('/api/judge', async (request: FastifyRequest, reply: FastifyReply) => {
    const limit = checkRateLimit(request.ip, env);
    if (!limit.allowed) {
      return reply
        .code(429)
        .header('Retry-After', String(limit.retryAfterSec ?? 3600))
        .send({
          error: 'Rate limit exceeded',
          message: 'Too many judge requests from this IP. Try again later.',
          retryAfterSec: limit.retryAfterSec,
        });
    }

    const result = await handleJudgeRequest({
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
