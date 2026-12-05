import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleProgressRequest } from '../progress/service';

export const config = {
  maxDuration: 15,
};

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const result = await handleProgressRequest({
    method: req.method,
    headers: req.headers as Record<string, string | string[] | undefined>,
    body: req.body,
    env: process.env,
  });
  res.status(result.status).json(result.body);
}
