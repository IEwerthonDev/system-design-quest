import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleJudgeRequest } from '../judge/handle-judge-request';
import { API_POLICIES } from '../platform/policies';
import { withApiGuard, type GuardContext } from '../platform/request-guard';

export const config = {
  maxDuration: 60,
};

export async function judgeHandler(req: VercelRequest, res: VercelResponse, ctx: GuardContext): Promise<void> {
  const result = await handleJudgeRequest({ body: req.body, ip: ctx.ip, env: process.env });
  for (const [key, value] of Object.entries(result.headers ?? {})) res.setHeader(key, value);
  res.status(result.status).json(result.body);
}

export default withApiGuard(API_POLICIES.judge, judgeHandler);
