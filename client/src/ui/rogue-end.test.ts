import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyProgressEvent, emptyProgress, totalXp, type ProgressEvent, type ProgressState } from '@sdq/shared';
import { setLocale } from '../i18n/locale';
import { ROGUE_END_EN, ROGUE_END_PT_BR } from '../i18n/catalog-rogue-end';
import type { RogueApi, RogueBoardResult, RogueSubmitResult } from '../rogue/rogue-api';
import { resetRogueProgressClaimsForTests } from '../rogue/rogue-progress';
import { recordTestRun } from '../rogue/rogue-run.test-helper';
import { renderRogueEnd, type RogueEndDeps } from './rogue-end';

const NOW = new Date('2026-12-05T12:00:00Z');
const entry = (nickname: string, score: number) => ({ nickname, score, result: 'cashout' as const, rounds: 2, wounded: 0, createdAt: '2026-12-05T10:00:00.000Z' });

function harness(submit: RogueSubmitResult | Error, board: RogueBoardResult = { ok: true, entries: [] }) {
  let progress: ProgressState = emptyProgress();
  const events: ProgressEvent[] = [];
  const submitted: unknown[] = [];
  const api: RogueApi = {
    submit: vi.fn(async (log) => {
      submitted.push(log);
      if (submit instanceof Error) throw submit;
      return submit;
    }),
    board: vi.fn(async () => board),
  };
  const deps: RogueEndDeps = {
    api,
    now: () => NOW,
    origin: 'https://grimoire.test',
    track: vi.fn(),
    recordProgress: (e) => {
      events.push(e);
      const out = applyProgressEvent(progress, e);
      progress = out.state;
      return out;
    },
    totalXp: () => totalXp(progress),
  };
  return { api, deps, events, submitted };
}

function mount(run: ReturnType<typeof recordTestRun>, deps: RogueEndDeps, nickname: string | null = 'ana') {
  const host = document.createElement('div');
  document.body.append(host);
  const actions = { onPlayAgain: vi.fn(), onBoard: vi.fn() };
  const handle = renderRogueEnd(host, { ...run, nickname }, actions, deps);
  return { host, actions, handle, q: (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`) };
}

beforeEach(() => {
  setLocale('pt-BR');
  resetRogueProgressClaimsForTests();
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('tela final do Ultimato (RG-06.4, RG-09, RG-10)', () => {
  it('shows the provisional score first, then the server score once verified', async () => {
    const run = recordTestRun(5);
    const { deps, submitted } = harness({ status: 'verified', score: run.state.finalScore!, result: 'cashout', official: true, rank: 2 }, { ok: true, entries: [entry('bia', 9999), entry('ana', run.state.finalScore!)] });
    const { q, handle } = mount(run, deps);
    expect(q('rogue-end-score')!.dataset.verify).toBe('pending');
    expect(q('rogue-end-verify')!.textContent).toContain('Provisória');
    const snap = await handle.settled;
    expect(snap).toMatchObject({ provisionalScore: run.state.finalScore, serverScore: run.state.finalScore, verify: 'verified' });
    expect(q('rogue-end-score')!.dataset.verify).toBe('verified');
    expect(q('rogue-end-verify')!.textContent).toContain('Verificada');
    expect((submitted[0] as { commands: unknown[] }).commands).toEqual(run.log.commands);
  });

  it('a network error keeps the provisional score marked "não verificada" and offers a retry', async () => {
    const run = recordTestRun(6);
    const { deps, api } = harness(new TypeError('offline'));
    const { q, handle } = mount(run, deps);
    const snap = await handle.settled;
    expect(snap).toMatchObject({ verify: 'unverified', serverScore: null });
    expect(q('rogue-end-score-value')!.textContent!.replace(/\D/g, '')).toBe(String(run.state.finalScore));
    expect(q('rogue-end-verify')!.textContent).toMatch(/Não verificada/);
    (api.submit as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ status: 'verified', score: run.state.finalScore!, result: 'cashout', official: true, rank: 1 });
    q('rogue-end-retry')!.click();
    await vi.waitFor(() => expect(q('rogue-end-score')!.dataset.verify).toBe('verified'));
  });

  it('401, 429 and 503 keep it unverified; 422 shows the rejection code', async () => {
    const cases: [RogueSubmitResult, RegExp, string][] = [
      [{ status: 'unauthenticated' }, /entre com sua conta/, 'unverified'],
      [{ status: 'rateLimited', retryAfterSec: 600 }, /10 min/, 'unverified'],
      [{ status: 'unavailable' }, /fora do ar/, 'unverified'],
      [{ status: 'rejected', code: 'OFFER_MISMATCH' }, /OFFER_MISMATCH/, 'rejected'],
      [{ status: 'tooLarge' }, /256 KB/, 'rejected'],
    ];
    for (const [res, text, verify] of cases) {
      resetRogueProgressClaimsForTests();
      const { deps } = harness(res);
      const { q, handle } = mount(recordTestRun(7), deps);
      expect((await handle.settled).verify).toBe(verify);
      expect(q('rogue-end-verify')!.textContent).toMatch(text);
      expect(q('rogue-end-board-note')!.textContent).toMatch(/fora do ranking/);
    }
  });

  it('ranking marks the player at the rank the server gave, even when the board is from before the submission', async () => {
    const run = recordTestRun(8);
    const { deps } = harness({ status: 'verified', score: run.state.finalScore!, result: 'cashout', official: true, rank: 2 }, { ok: true, entries: [entry('bia', 9999), entry('caio', 1)] });
    const { q, handle } = mount(run, deps);
    await handle.settled;
    const rows = [...q('rogue-end-board')!.querySelectorAll('li')];
    expect(rows.map((r) => r.querySelector('.who')!.firstChild!.textContent)).toEqual(['bia', 'ana', 'caio']);
    expect(rows[1]!.dataset.you).toBe('true');
    expect(q('rogue-end-board-note')!.textContent).toBe('Você ficou em 2º');
  });

  it('daily run uses the day board; a second daily run is practice', async () => {
    const run = recordTestRun(0, { daily: '2026-12-05' });
    const { deps, api } = harness({ status: 'verified', score: run.state.finalScore!, result: 'cashout', official: false, rank: null });
    const { q, handle } = mount(run, deps);
    await handle.settled;
    expect(api.board).toHaveBeenCalledWith({ board: 'daily', date: '2026-12-05' });
    expect(q('rogue-end-board')!.querySelector('h2')!.textContent).toBe('Ranking do dia 2026-12-05');
    expect(q('rogue-end-board-note')!.textContent).toMatch(/Treino/);
  });

  it('emits one rogue progress event per run, with the XP of the formula, and shows it in the XP box', async () => {
    const run = recordTestRun(9);
    const { deps, events } = harness({ status: 'network' });
    const first = mount(run, deps);
    await first.handle.settled;
    const clean = run.state.rounds.filter((r) => r.wave.outcome === 'clean').length;
    const wounded = run.state.rounds.length - clean;
    const lines = first.host.querySelector('[data-testid="result-xp-lines"]');
    expect(lines?.textContent).toContain(`Ultimato · limpas: ${clean}, feridas: ${wounded}`);
    expect(lines?.textContent).toContain(`+${Math.min(300, 20 * clean + 10 * wounded)}`);
    expect(first.host.querySelector('[data-achievement="rogue_cashout"]')).not.toBeNull();
    first.handle.destroy();
    const again = mount(run, deps);
    await again.handle.settled;
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({ kind: 'rogue', runKey: `seed:9:v3`, result: 'cashout', cleanRounds: clean, woundedRounds: wounded, activeCurses: run.state.curses.length, boonOffers: run.state.boonHistory.length, boonsPicked: run.state.boonHistory.filter((h) => h.chosen != null).length, at: NOW.toISOString() });
  });

  it('actions: play again, back to the board and share the seed link', async () => {
    const run = recordTestRun(10);
    const { deps } = harness({ status: 'network' });
    const share = vi.fn(async () => 'copied' as const);
    const { q, actions, handle } = mount(run, { ...deps, share });
    await handle.settled;
    q('rogue-end-again')!.click();
    q('rogue-end-board-btn')!.click();
    q('rogue-end-back')!.click();
    expect(actions.onPlayAgain).toHaveBeenCalledOnce();
    expect(actions.onBoard).toHaveBeenCalledTimes(2);
    q('rogue-end-share')!.click();
    await vi.waitFor(() => expect(q('rogue-end-status')!.textContent).toBe('Link copiado.'));
    expect(share).toHaveBeenCalledWith('https://grimoire.test/play?ultimato=10&rules=v3', expect.stringContaining('Ultimato'));
  });

  it('shows seed, rounds by word (not only colour), curses and relics', async () => {
    const run = recordTestRun(11, { cashOutAt: 4 });
    const { deps } = harness({ status: 'network' });
    const { q, handle } = mount(run, deps);
    await handle.settled;
    expect(q('rogue-end-seed')!.textContent).toBe('Semente 11 · regras v3');
    const cells = [...q('rogue-end-rounds')!.querySelectorAll('li')];
    expect(cells).toHaveLength(10);
    expect(cells[0]!.getAttribute('aria-label')).toMatch(/^Rodada 1: (Limpa|Ferida)$/);
    expect(cells[9]!.getAttribute('aria-label')).toBe('Rodada 10: Não jogada');
    if (run.state.curses.length) expect(q('rogue-end-curses')!.querySelectorAll('li')).toHaveLength(run.state.curses.length);
  });

  it('PT and EN catalogs have the same keys', () => {
    expect(Object.keys(ROGUE_END_EN).sort()).toEqual(Object.keys(ROGUE_END_PT_BR).sort());
  });
});
