/** AD-066 + sessão 13: o ranking por tempo saiu de vez; qualquer chamada a /api/leaderboard recebe 410. Os dados antigos ficam no KV. */
export const LEADERBOARD_GONE_BODY = {
  error: 'Gone',
  code: 'TIME_RANKING_RETIRED',
  message: 'The time ranking was retired. The Ultimato board lives at /api/rogue.',
} as const;

export const LEADERBOARD_GONE_ACTION = 'leaderboard-gone';
