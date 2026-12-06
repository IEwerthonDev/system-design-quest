import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { LEADERBOARD_DEFAULT_LIMIT } from '@sdq/shared';
import { resolveLeaderboardBoard } from '../leaderboard/season';
import { createLeaderboardService, type LeaderboardService } from '../leaderboard/service';
import { InMemoryLeaderboardStore, type LeaderboardStore } from '../leaderboard/store';

export interface LeaderboardRouteOptions {
  store?: LeaderboardStore;
  service?: LeaderboardService;
}

/** The time ranking was retired with Speedrun (AD-066): old entries stay readable, nothing new is written. */
export const TIME_RANKING_RETIRED = {
  error: 'Gone',
  code: 'TIME_RANKING_RETIRED',
  message: 'The time ranking was retired; existing entries stay readable through GET.',
} as const;

export async function registerLeaderboardRoutes(
  app: FastifyInstance,
  options: LeaderboardRouteOptions = {},
): Promise<LeaderboardService> {
  const store = options.store ?? new InMemoryLeaderboardStore();
  const service = options.service ?? createLeaderboardService(store);

  app.post('/api/leaderboard', async (_request: FastifyRequest, reply: FastifyReply) => reply.code(410).send(TIME_RANKING_RETIRED));

  app.get(
    '/api/leaderboard/:problemId',
    async (
      request: FastifyRequest<{ Params: { problemId: string }; Querystring: { limit?: string; season?: string } }>,
      reply: FastifyReply,
    ) => {
      const { problemId } = request.params;
      const board = resolveLeaderboardBoard(problemId, request.query.season);
      if (!board.ok) {
        return reply.code(400).send({
          error: 'Invalid request',
          message: board.message,
        });
      }

      const limitRaw = request.query.limit;
      let limit = LEADERBOARD_DEFAULT_LIMIT;
      if (limitRaw !== undefined) {
        const parsedLimit = Number(limitRaw);
        if (!Number.isFinite(parsedLimit) || parsedLimit < 1) {
          return reply.code(400).send({
            error: 'Invalid request',
            message: 'limit must be a positive number',
          });
        }
        limit = Math.min(Math.floor(parsedLimit), LEADERBOARD_DEFAULT_LIMIT);
      }

      const entries = await service.list(problemId, limit, board.season);
      return reply.code(200).send({ problemId, season: board.season, frozen: board.frozen, entries });
    },
  );

  return service;
}
