import { beforeEach, describe, expect, it } from 'vitest';
import { URL_SHORTENER_ID } from '@sdq/shared';
import { buildApp } from '../main';
import { InMemoryLeaderboardStore } from '../leaderboard/store';
import { createLeaderboardService, resetLeaderboardEntryCounterForTests } from '../leaderboard/service';

describe('leaderboard routes (time ranking retired, AD-066)', () => {
  beforeEach(() => {
    resetLeaderboardEntryCounterForTests();
  });

  it('GET still lists the entries already stored', async () => {
    const store = new InMemoryLeaderboardStore();
    await createLeaderboardService(store).submit({ problemId: URL_SHORTENER_ID, playerNickname: 'fast_dev', elapsedMs: 60000, score: 85, verdict: 'PASS' });
    const app = await buildApp({ leaderboardStore: store });

    const get = await app.inject({ method: 'GET', url: `/api/leaderboard/${URL_SHORTENER_ID}` });

    expect(get.statusCode).toBe(200);
    const list = get.json() as { entries: Array<{ playerNickname: string }> };
    expect(list.entries.map((e) => e.playerNickname)).toEqual(['fast_dev']);
  });

  it('POST answers 410 and writes nothing, even for a qualifying time', async () => {
    const store = new InMemoryLeaderboardStore();
    const app = await buildApp({ leaderboardStore: store });

    const post = await app.inject({
      method: 'POST',
      url: '/api/leaderboard',
      payload: { problemId: URL_SHORTENER_ID, playerNickname: 'fast_dev', elapsedMs: 60000, score: 85, verdict: 'PASS' },
    });

    expect(post.statusCode).toBe(410);
    expect(post.json()).toMatchObject({ code: 'TIME_RANKING_RETIRED' });
    const get = await app.inject({ method: 'GET', url: `/api/leaderboard/${URL_SHORTENER_ID}` });
    expect((get.json() as { entries: unknown[] }).entries).toHaveLength(0);
  });
});
