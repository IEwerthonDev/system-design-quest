import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleRogueRequest } from '../rogue/http';

export const config = {
  maxDuration: 30,
};

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const result = await handleRogueRequest({
    method: req.method,
    query: req.query as Record<string, string | string[] | undefined>,
    headers: req.headers as Record<string, string | string[] | undefined>,
    body: req.body,
    env: process.env,
  });
  for (const [k, v] of Object.entries(result.headers ?? {})) res.setHeader(k, v);
  res.status(result.status).json(result.body);
}
