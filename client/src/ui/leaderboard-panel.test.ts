import { describe, expect, it, beforeEach, vi } from 'vitest';
import { mountLeaderboardPanel } from './leaderboard-panel';
import { setLocale } from '../i18n/locale';

describe('mountLeaderboardPanel', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it('stays visually hidden on mount despite display:flex (empty Fechar modal regression)', () => {
    const panel = mountLeaderboardPanel(document.body);
    expect(panel.root.hidden).toBe(true);
    expect(getComputedStyle(panel.root).display).toBe('none');
  });

  it('renders entries from fetchLeaderboard', async () => {
    const fetchLeaderboard = vi.fn().mockResolvedValue({
      problemId: 'url-shortener',
      entries: [
        {
          id: 'lb-1',
          problemId: 'url-shortener',
          playerNickname: 'fast_dev',
          elapsedMs: 60000,
          score: 85,
          verdict: 'PASS' as const,
          createdAt: '2026-07-27T12:00:00.000Z',
        },
      ],
    });

    setLocale('pt-BR');
    const panel = mountLeaderboardPanel(document.body, { fetchLeaderboard });
    await panel.show('url-shortener', 'URL Shortener');

    expect(panel.root.hidden).toBe(false);
    const body = panel.root.querySelector('[data-testid="leaderboard-body"]');
    expect(body?.textContent).toContain('fast_dev');
    expect(body?.textContent).toContain('01:00');
    expect([...panel.root.querySelectorAll('th')].map((th) => th.textContent)).toEqual(['#', 'Jogador', 'Tempo', 'Nota']);
  });

  it('shows empty message when no entries', async () => {
    const fetchLeaderboard = vi.fn().mockResolvedValue({
      problemId: 'url-shortener',
      entries: [],
    });

    const panel = mountLeaderboardPanel(document.body, { fetchLeaderboard });
    await panel.show('url-shortener', 'URL Shortener');

    const body = panel.root.querySelector('[data-testid="leaderboard-body"]');
    expect(body?.textContent).toContain('Nenhum tempo registrado');
  });

  it('v2 missions open on the v2 board and switch to the frozen "antes da v2" board', async () => {
    setLocale('pt-BR');
    const entry = (nick: string) => ({ id: nick, problemId: 'rate-limiter', playerNickname: nick, elapsedMs: 60000, score: 85, verdict: 'PASS' as const, createdAt: '2026-07-27T12:00:00.000Z' });
    const fetchLeaderboard = vi.fn(async (_id: string, season?: 'v2' | 'legacy') =>
      season === 'legacy' ? { problemId: 'rate-limiter', frozen: true, entries: [entry('antigo')] } : { problemId: 'rate-limiter', frozen: false, entries: [entry('novo')] },
    );
    const panel = mountLeaderboardPanel(document.body, { fetchLeaderboard });
    await panel.show('rate-limiter', 'API que aguenta picos');
    const tabV2 = panel.root.querySelector<HTMLButtonElement>('[data-testid="leaderboard-tab-v2"]')!;
    const tabLegacy = panel.root.querySelector<HTMLButtonElement>('[data-testid="leaderboard-tab-legacy"]')!;
    expect([tabV2.textContent, tabLegacy.textContent]).toEqual(['v2', 'antes da v2']);
    expect(tabV2.getAttribute('aria-selected')).toBe('true');
    expect(fetchLeaderboard).toHaveBeenLastCalledWith('rate-limiter', 'v2');
    expect(panel.root.querySelector('[data-testid="leaderboard-body"]')!.textContent).toContain('novo');
    expect(panel.root.querySelector<HTMLElement>('[data-testid="leaderboard-note"]')!.hidden).toBe(true);
    tabLegacy.click();
    await vi.waitFor(() => expect(panel.root.querySelector('[data-testid="leaderboard-body"]')!.textContent).toContain('antigo'));
    expect(fetchLeaderboard).toHaveBeenLastCalledWith('rate-limiter', 'legacy');
    expect(tabLegacy.getAttribute('aria-selected')).toBe('true');
    expect(panel.root.querySelector('[data-testid="leaderboard-note"]')!.textContent).toContain('Congelado');
  });

  it('archived missions show only their frozen board, without tabs', async () => {
    const fetchLeaderboard = vi.fn().mockResolvedValue({ problemId: 'youtube', frozen: true, entries: [] });
    const panel = mountLeaderboardPanel(document.body, { fetchLeaderboard });
    await panel.show('youtube', 'Streaming de Vídeo', { archived: true });
    expect(fetchLeaderboard).toHaveBeenCalledWith('youtube', 'legacy');
    expect(panel.root.querySelector<HTMLElement>('[data-testid="leaderboard-tabs"]')!.hidden).toBe(true);
    expect(panel.root.querySelector('[data-testid="leaderboard-note"]')!.textContent).toContain('Arquivo');
    expect(panel.root.querySelector('[data-testid="leaderboard-body"]')!.textContent).toBe('Nenhum tempo ficou registrado antes da v2.');
  });
});
