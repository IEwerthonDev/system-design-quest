import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleProgressRequest } from '../progress/service';
import { API_POLICIES } from '../platform/policies';
import { withApiGuard } from '../platform/request-guard';

export const config = {
  maxDuration: 15,
};

export default withApiGuard(API_POLICIES.progress, async (req: VercelRequest, res: VercelResponse) => {
  const result = await handleProgressRequest({
    method: req.method,
    headers: req.headers as Record<string, string | string[] | undefined>,
    body: req.body,
    env: process.env,
  });
  res.status(result.status).json(result.body);
});
