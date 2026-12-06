import type { FastifyInstance, FastifyReply } from 'fastify';
import { LEADERBOARD_GONE_BODY } from '../platform/retired';

export async function registerRetiredRoutes(app: FastifyInstance): Promise<void> {
  const gone = async (_request: unknown, reply: FastifyReply) => reply.code(410).send(LEADERBOARD_GONE_BODY);
  app.all('/api/leaderboard', gone);
  app.all('/api/leaderboard/*', gone);
}
