import { describe, expect, it } from 'vitest';
import { createRogueService, dailyStillOpen } from './service';
import { InMemoryRogueStore, mergeIntoBoard, type RogueEntry } from './store';
import { recordLog } from './test-logs';

const DAY = '2026-12-05';
const NOON = Date.parse(`${DAY}T12:00:00Z`);

function setup(nowMs = NOON) {
  const store = new InMemoryRogueStore();
  return { store, service: createRogueService(store, () => nowMs) };
}

describe('rogue service (RG-09)', () => {
  it('stores the score the replay computed and ignores the client score', async () => {
    const { store, service } = setup();
    const { log, state } = recordLog(42);
    const out = await service.submit({ userId: 'u1', nickname: 'ana', log: { ...log, clientScore: 999_999, score: 999_999 } });
    expect(out).toMatchObject({ ok: true, score: state.finalScore, result: 'cashout', official: true, rank: 1 });
    const board = await service.bySeed(42, 'v3');
    expect(board).toHaveLength(1);
    expect(board[0]).toMatchObject({ nickname: 'ana', score: state.finalScore, rounds: 2 });
    expect(store.counters.get(`stats:rogue:${DAY}:result:cashout`)).toBe(1);
  });

  it('live wave: the score the server replays with every fix and its instant is the one the client saw; a fix back in time is refused', async () => {
    const { service } = setup();
    const { log, state } = recordLog(43, { cashOutAt: 4, fixAt: 18 });
    expect(log.commands.some((c) => c.kind === 'edit')).toBe(true);
    expect(await service.submit({ userId: 'u1', nickname: 'ana', log })).toMatchObject({ ok: true, score: state.finalScore });
    const plain = recordLog(43, { cashOutAt: 4 });
    expect(state.finalScore).not.toBe(plain.state.finalScore);
    const i = log.commands.findIndex((c) => c.kind === 'edit');
    const early = { ...log, commands: [...log.commands.slice(0, i + 1), { ...log.commands[i]!, at: 2 }, ...log.commands.slice(i + 1)] };
    expect(await service.submit({ userId: 'u2', nickname: 'bia', log: early })).toMatchObject({ ok: false, status: 422, code: 'EDIT_OUT_OF_ORDER', index: i + 1 });
  });

  it('daily: the first finished run is official, the second is practice', async () => {
    const { service } = setup();
    const { log } = recordLog(0, { daily: DAY });
    expect(await service.submit({ userId: 'u1', nickname: 'ana', log })).toMatchObject({ ok: true, official: true, rank: 1 });
    expect(await service.submit({ userId: 'u1', nickname: 'ana', log })).toMatchObject({ ok: true, official: false, rank: null });
    expect(await service.daily(DAY)).toHaveLength(1);
  });

  it('rejects a tampered log with its code and counts the rejection', async () => {
    const { store, service } = setup();
    const { log } = recordLog(7, { cashOutAt: 4 });
    const i = log.commands.findIndex((c) => c.kind === 'choose');
    const cmd = log.commands[i] as { kind: 'choose'; index: number; offered: string[] };
    const tampered = { ...log, commands: log.commands.map((c, j) => (j === i ? { ...cmd, offered: [...cmd.offered].reverse() } : c)) };
    expect(await service.submit({ userId: 'u1', nickname: 'ana', log: tampered })).toMatchObject({ ok: false, status: 422, code: 'OFFER_MISMATCH', index: i });
    expect(store.counters.get(`stats:rogue:${DAY}:reject:OFFER_MISMATCH`)).toBe(1);
    const locked = { ...log, commands: [{ kind: 'seal', graph: { nodes: [{ id: 'c', type: 'cache_redis', label: '', position: { x: 0, y: 0 } }], edges: [] } }] };
    expect(await service.submit({ userId: 'u1', nickname: 'ana', log: locked })).toMatchObject({ code: 'LOCKED_COMPONENT' });
  });

  it('a daily run from another day is DAILY_EXPIRED; one hour after midnight still counts', async () => {
    const { log } = recordLog(0, { daily: DAY });
    expect(await setup(Date.parse('2026-12-07T00:10:00Z')).service.submit({ userId: 'u1', nickname: 'ana', log })).toMatchObject({ ok: false, code: 'DAILY_EXPIRED' });
    expect(await setup(Date.parse('2026-12-06T00:59:00Z')).service.submit({ userId: 'u1', nickname: 'ana', log })).toMatchObject({ ok: true });
    expect(dailyStillOpen(DAY, Date.parse('2026-12-04T23:59:00Z'))).toBe(false);
    expect(dailyStillOpen('garbage', NOON)).toBe(false);
  });

  it('counts the chosen curses and the offered, picked and skipped boons', async () => {
    const { store, service } = setup();
    let found = false;
    for (let seed = 1; seed < 40 && !found; seed++) {
      const { log, state } = recordLog(seed, { cashOutAt: null });
      if (state.boonHistory.length === 0) continue;
      found = true;
      await service.submit({ userId: 'u1', nickname: 'ana', log });
      for (const h of state.offerHistory) if (h.chosen) expect(store.counters.get(`stats:rogue:${DAY}:choice:${h.chosen}`)).toBeGreaterThan(0);
      for (const id of state.boonHistory[0]!.ids) expect(store.counters.get(`stats:rogue:${DAY}:boon_offered:${id}`)).toBeGreaterThan(0);
      expect(store.counters.get(`stats:rogue:${DAY}:boon:skip`)).toBe(state.boonHistory.length);
    }
    expect(found).toBe(true);
  });
});

describe('rogue board', () => {
  const entry = (userId: string, score: number, wounded: number, createdAt: string): RogueEntry => ({ nickname: userId, userId, score, result: 'cashout', rounds: 4, wounded, seed: 1, rules: 'v3', createdAt });

  it('orders by score, then fewer wounded rounds, then the earliest submission, keeping each user’s best', () => {
    let board: RogueEntry[] = [];
    board = mergeIntoBoard(board, entry('a', 100, 2, '2026-12-05T10:00:00Z'));
    board = mergeIntoBoard(board, entry('b', 100, 1, '2026-12-05T11:00:00Z'));
    board = mergeIntoBoard(board, entry('c', 100, 1, '2026-12-05T09:00:00Z'));
    board = mergeIntoBoard(board, entry('d', 300, 5, '2026-12-05T12:00:00Z'));
    board = mergeIntoBoard(board, entry('d', 200, 0, '2026-12-05T13:00:00Z'));
    expect(board.map((e) => e.userId)).toEqual(['d', 'c', 'b', 'a']);
    expect(board[0]!.score).toBe(300);
  });

  it('keeps at most 50 entries', () => {
    let board: RogueEntry[] = [];
    for (let i = 0; i < 60; i++) board = mergeIntoBoard(board, entry(`u${i}`, i, 0, '2026-12-05T10:00:00Z'));
    expect(board).toHaveLength(50);
    expect(board[0]!.score).toBe(59);
  });
});
