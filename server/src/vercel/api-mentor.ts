import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleMentorRequest } from '../mentor/handle-mentor-request';
import { API_POLICIES } from '../platform/policies';
import { withApiGuard, type GuardContext } from '../platform/request-guard';

export const config = {
  maxDuration: 60,
};

export async function mentorHandler(req: VercelRequest, res: VercelResponse, ctx: GuardContext): Promise<void> {
  const result = await handleMentorRequest({ body: req.body, ip: ctx.ip, env: process.env });
  for (const [key, value] of Object.entries(result.headers ?? {})) res.setHeader(key, value);
  res.status(result.status).json(result.body);
}

export default withApiGuard(API_POLICIES.mentor, mentorHandler);
