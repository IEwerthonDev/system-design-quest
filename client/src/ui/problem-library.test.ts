import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatUsd, getProblem, listProblems } from '@sdq/shared';
import { mountProblemLibrary, shouldWarnHardSelection, shouldWarnSpeedrunMedium } from './problem-library';
import { recordCompletion, resetProgress } from '../storage/progress';

class MemoryStorage implements Storage {
  private store = new Map<string, string>();

  get length(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }

  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.store.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
}

describe('problem library helpers', () => {
  it('shouldWarnHardSelection when no easy completed', () => {
    const netflix = getProblem('netflix-streaming')!;
    expect(shouldWarnHardSelection(netflix, 0)).toBe(true);
    expect(shouldWarnHardSelection(netflix, 1)).toBe(false);
  });

  it('shouldWarnSpeedrunMedium when fewer than 2 easy completed', () => {
    const youtube = getProblem('youtube')!;
     expect(shouldWarnSpeedrunMedium('speedrun', youtube, 1)).toBe(true);
    expect(shouldWarnSpeedrunMedium('study', youtube, 0)).toBe(false);
    expect(shouldWarnSpeedrunMedium('speedrun', youtube, 2)).toBe(false);
  });
});

describe('problem library UI', () => {
  let container: HTMLDivElement;
  let storage: MemoryStorage;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    storage = new MemoryStorage();
    resetProgress(storage);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ authenticated: false }),
      }),
    );
  });

  afterEach(() => {
    container.remove();
    document.getElementById('sdq-library-styles')?.remove();
    document.getElementById('sdq-auth-styles')?.remove();
    document.querySelectorAll('.sdq-auth-modal, .sdq-auth__toast').forEach((el) => el.remove());
    vi.unstubAllGlobals();
  });

  it('starts the guided tutorial from the Tutorial badge on the URL shortener card', () => {
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true }, storage);
    const tutorial = container.querySelector<HTMLButtonElement>('[data-testid="problem-tutorial-url-shortener"]');
    expect(tutorial?.tagName).toBe('BUTTON');
    tutorial!.click();
    expect(onSelect).toHaveBeenCalledWith({ problemId: 'url-shortener', mode: 'study', guided: true });
    expect(container.querySelectorAll('[data-testid^="problem-tutorial-"]')).toHaveLength(1);
  });

  it('renders the board with the 5 v2 missions in track order', () => {
    mountProblemLibrary(container, { onSelect: () => undefined }, storage);
    expect(container.querySelector('[data-testid="problem-library"]')).toBeTruthy();
    const cards = [...container.querySelectorAll<HTMLElement>('[data-testid^="problem-card-"]')];
    expect(cards.map((c) => c.dataset.testid!.replace('problem-card-', ''))).toEqual(['url-shortener', 'rate-limiter', 'chat-system', 'news-feed', 'delivery-app']);
    expect(container.querySelector('[data-testid="problem-card-netflix-streaming"]')).toBeNull();
  });

  it('filters hard missions to the delivery app', () => {
    const library = mountProblemLibrary(container, { onSelect: () => undefined }, storage);
    library.setFilter('hard');

    expect(container.querySelector('[data-testid="problem-card-delivery-app"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-testid^="problem-card-"]')).toHaveLength(1);
  });

  it('"Com teto de custo" lists only quests with a cost cap and shows the cap on each row', () => {
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    container.querySelector<HTMLButtonElement>('[data-testid="library-filter-budget"]')!.click();
    const rows = [...container.querySelectorAll<HTMLElement>('[data-testid^="problem-card-"]')];
    const budgeted = listProblems().filter((p) => p.costBudget).map((p) => p.id).sort();
    expect(rows.map((r) => r.dataset.testid!.replace('problem-card-', '')).sort()).toEqual(budgeted);
    expect(container.querySelector('[data-testid="library-filter-budget"]')?.getAttribute('aria-pressed')).toBe('true');
    const cap = container.querySelector('[data-testid="problem-budget-rate-limiter"]');
    expect(cap?.textContent).toContain(formatUsd(getProblem('rate-limiter')!.costBudget!.monthlyUsd, 'pt-BR'));
    expect(container.querySelector('[data-testid="problem-budget-url-shortener"]')).toBeNull();
  });

  it('"Continue de onde parou" agrees in number: 1 missão, 2 missões', () => {
    recordCompletion('url-shortener', 'PASS', 88, storage);
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    expect(container.querySelector('.sdq-library__next-why')!.textContent).toBe('É a próxima da trilha: você já concluiu 1 missão.');
    recordCompletion('rate-limiter', 'PASS', 88, storage);
    container.innerHTML = '';
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    expect(container.querySelector('.sdq-library__next-why')!.textContent).toBe('É a próxima da trilha: você já concluiu 2 missões.');
  });

  it('F3: the crest shows level and XP from local progress and opens the profile', () => {
    recordCompletion('url-shortener', 'PASS', 88, storage);
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    const crest = container.querySelector<HTMLButtonElement>('[data-testid="library-crest"]')!;
    expect(crest.querySelector('[data-testid="library-crest-xp"]')!.textContent).toBe('113 / 200 XP');
    expect(crest.getAttribute('aria-label')).toContain('Aprendiz');
    expect(container.querySelector('[data-testid="problem-xp-delivery-app"]')!.textContent).toBe('+350 XP');
    crest.click();
    const panel = document.querySelector('[data-testid="profile-panel"]')!;
    expect(panel.querySelector('[data-testid="profile-ach-first_seal"]')!.getAttribute('data-locked')).toBe('false');
    expect(panel.querySelector('[data-testid="profile-ach-scribe"]')!.getAttribute('data-locked')).toBe('true');
    expect(panel.querySelectorAll('[data-testid^="profile-ach-"]')).toHaveLength(18);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.querySelector('[data-testid="profile-panel"]')).toBeNull();
  });

  it('filters easy problems to include url-shortener with tutorial badge', () => {
    const library = mountProblemLibrary(container, { onSelect: () => undefined }, storage);
    library.setFilter('easy');

    const card = container.querySelector('[data-testid="problem-card-url-shortener"]');
    expect(card).toBeTruthy();
    expect(card?.textContent).toContain('Tutorial');
    expect(container.querySelectorAll('[data-testid^="problem-card-"]')).toHaveLength(2);
  });

  it('shows progress counters per difficulty tier', () => {
    recordCompletion('url-shortener', 'PARTIAL', 75, storage);
    recordCompletion('rate-limiter', 'PASS', 85, storage);

    mountProblemLibrary(container, { onSelect: () => undefined }, storage);

    expect(
      container.querySelector('[data-testid="library-progress-easy"]')?.textContent,
    ).toContain('2 de 2');
  });

  it('shows progress percent badges by difficulty and persists after remount', () => {
    recordCompletion('url-shortener', 'PASS', 90, storage);

    mountProblemLibrary(container, { onSelect: () => undefined }, storage);

    const expected = Math.round((1 / 2) * 100);
    expect(
      container.querySelector('[data-testid="library-progress-easy"]')?.getAttribute(
        'data-progress-percent',
      ),
    ).toBe(String(expected));
    expect(
      container.querySelector('[data-testid="library-progress-easy"]')?.textContent,
    ).toContain('1 de 2');

    container.replaceChildren();
    mountProblemLibrary(container, { onSelect: () => undefined }, storage);
    expect(
      container.querySelector('[data-testid="library-progress-easy"]')?.getAttribute(
        'data-progress-percent',
      ),
    ).toBe(String(expected));
  });

  it('calls onSelect when study button clicked', () => {
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect }, storage);

    container
      .querySelector<HTMLButtonElement>('[data-testid="problem-study-chat-system"]')
      ?.click();

    expect(onSelect).toHaveBeenCalledWith({
      problemId: 'chat-system',
      mode: 'study',
    });
  });

  it('opens Study Mode sandbox from library CTA', () => {
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true }, storage);

    container.querySelector<HTMLButtonElement>('[data-testid="library-sandbox-cta"]')!.click();

    expect(onSelect).toHaveBeenCalledWith({
      problemId: '__sandbox__',
      mode: 'sandbox',
    });
  });

  it('opens ranking panel when ranking button clicked', async () => {
    const fetchLeaderboard = vi.fn().mockResolvedValue({
      problemId: 'url-shortener',
      entries: [],
    });

    mountProblemLibrary(container, { onSelect: () => undefined, fetchLeaderboard }, storage);

    container
      .querySelector<HTMLButtonElement>('[data-testid="problem-ranking-url-shortener"]')
      ?.click();

    await vi.waitFor(() => {
      expect(fetchLeaderboard).toHaveBeenCalledWith('url-shortener');
    });

    expect(container.querySelector('[data-testid="leaderboard-panel"]')?.hidden).toBe(false);
  });

  it('shows warning banner for hard selection without easy progress', () => {
    mountProblemLibrary(container, { onSelect: () => undefined }, storage);
    librarySetHardAndClick(container);

    const warning = container.querySelector('[data-testid="library-warning"]');
    expect(warning?.hidden).toBe(false);
    expect(warning?.textContent).toContain('difícil');
  });

  it('marks completed problems with Concluído badge', () => {
    recordCompletion('chat-system', 'PASS', 90, storage);
    mountProblemLibrary(container, { onSelect: () => undefined }, storage);

    const card = container.querySelector('[data-testid="problem-card-chat-system"]');
    expect(card?.textContent).toContain('Concluído');
  });

  it('renders EN and PT-BR locale buttons with pt-BR active by default', () => {
    mountProblemLibrary(container, { onSelect: () => undefined }, storage);

    const en = container.querySelector('[data-testid="locale-en"]');
    const pt = container.querySelector('[data-testid="locale-pt-BR"]');
    expect(en).toBeTruthy();
    expect(pt).toBeTruthy();
    expect(pt?.classList.contains('sdq-library__locale-btn--active')).toBe(true);
    expect(en?.classList.contains('sdq-library__locale-btn--active')).toBe(false);
    expect(container.querySelector('.sdq-library__title')?.textContent).toBe('Quadro de missões');
    expect(
      container.querySelector('[data-testid="problem-title-url-shortener"]')?.textContent,
    ).toBe('Encurtador de links');
  });

  it('switches the sign-in button language with the locale buttons', () => {
    mountProblemLibrary(container, { onSelect: () => undefined }, storage);
    const signIn = () => container.querySelector('[data-testid="auth-sign-in"]')?.textContent;
    expect(signIn()).toBe('Entrar com Google');
    container.querySelector<HTMLButtonElement>('[data-testid="locale-en"]')?.click();
    expect(signIn()).toBe('Sign in with Google');
    expect(document.documentElement.lang).toBe('en');
    container.querySelector<HTMLButtonElement>('[data-testid="locale-pt-BR"]')?.click();
    expect(signIn()).toBe('Entrar com Google');
  });

  it('clicking EN updates chrome strings and localized titles; PT-BR restores', () => {
    mountProblemLibrary(container, { onSelect: () => undefined }, storage);

    container.querySelector<HTMLButtonElement>('[data-testid="locale-en"]')?.click();

    expect(
      container.querySelector('[data-testid="locale-en"]')?.classList.contains(
        'sdq-library__locale-btn--active',
      ),
    ).toBe(true);
    expect(container.querySelector('.sdq-library__title')?.textContent).toBe('Quest board');
    expect(
      container.querySelector('[data-testid="library-open-sessions"]')?.textContent,
    ).toBe('My sessions');
    expect(
      container.querySelector('[data-testid="problem-title-url-shortener"]')?.textContent,
    ).toBe('URL shortener');

    container.querySelector<HTMLButtonElement>('[data-testid="locale-pt-BR"]')?.click();

    expect(
      container.querySelector('[data-testid="locale-pt-BR"]')?.classList.contains(
        'sdq-library__locale-btn--active',
      ),
    ).toBe(true);
    expect(container.querySelector('.sdq-library__title')?.textContent).toBe('Quadro de missões');
    expect(
      container.querySelector('[data-testid="problem-title-url-shortener"]')?.textContent,
    ).toBe('Encurtador de links');
  });

  it('locale preference survives remount via storage', () => {
    mountProblemLibrary(container, { onSelect: () => undefined }, storage);
    container.querySelector<HTMLButtonElement>('[data-testid="locale-en"]')?.click();
    container.replaceChildren();
    document.getElementById('sdq-library-styles')?.remove();

    mountProblemLibrary(container, { onSelect: () => undefined }, storage);

    expect(
      container.querySelector('[data-testid="locale-en"]')?.classList.contains(
        'sdq-library__locale-btn--active',
      ),
    ).toBe(true);
    expect(container.querySelector('.sdq-library__title')?.textContent).toBe('Quest board');
    expect(
      container.querySelector('[data-testid="problem-title-url-shortener"]')?.textContent,
    ).toBe('URL shortener');
  });

  it('shows continue-session for latest in_progress and opens it on click', async () => {
    const older = {
      id: 'old',
      problemId: 'rate-limiter',
      playerNickname: 'alice',
      status: 'in_progress' as const,
      graph: { nodes: [], edges: [] },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const latest = {
      id: 'new',
      problemId: 'url-shortener',
      playerNickname: 'alice',
      status: 'in_progress' as const,
      graph: {
        nodes: [
          {
            id: 'n1',
            type: 'app_server' as const,
            label: 'App',
            position: { x: 0, y: 0, z: 0 },
          },
        ],
        edges: [],
      },
      createdAt: '2026-02-01T00:00:00.000Z',
      updatedAt: '2026-02-02T00:00:00.000Z',
      mode: 'study' as const,
    };
    const listSessionsFn = vi.fn().mockResolvedValue([older, latest]);
    const onContinueSession = vi.fn();

    mountProblemLibrary(
      container,
      {
        onSelect: () => undefined,
        onContinueSession,
        listSessionsFn,
        getNickname: () => 'alice',
      },
      storage,
    );

    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="continue-session"]')?.hidden).toBe(false);
    });
    expect(listSessionsFn).toHaveBeenCalledWith(
      { nickname: 'alice', status: 'in_progress' },
      expect.anything(),
    );

    container.querySelector<HTMLButtonElement>('[data-testid="continue-session"]')!.click();
    expect(onContinueSession).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'new', problemId: 'url-shortener' }),
    );
  });

  it('hides continue-session when nickname is empty without listing sessions', async () => {
    const listSessionsFn = vi.fn();
    mountProblemLibrary(
      container,
      {
        onSelect: () => undefined,
        onContinueSession: () => undefined,
        listSessionsFn,
        getNickname: () => '',
      },
      storage,
    );

    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="continue-session"]')?.hidden).toBe(true);
    });
    expect(listSessionsFn).not.toHaveBeenCalled();
  });

  it('looks up in-progress sessions under the account nickname after sign-in', async () => {
    storage.setItem('sdq-nickname', 'player_4821');
    const listSessionsFn = vi.fn().mockResolvedValue([]);

    mountProblemLibrary(
      container,
      {
        onSelect: () => undefined,
        onContinueSession: () => undefined,
        listSessionsFn,
        authUiOptions: {
          fetchMeFn: vi.fn().mockResolvedValue({
            authenticated: true,
            userId: 'u-1',
            publicNickname: 'ewerthon',
          }),
          loadLocalSessionsFn: () => [],
          clearAuthQuery: () => undefined,
          locationSearch: '',
        },
      },
      storage,
    );

    await vi.waitFor(() => {
      expect(listSessionsFn).toHaveBeenLastCalledWith(
        { nickname: 'ewerthon', status: 'in_progress' },
        expect.anything(),
      );
    });
    expect(storage.getItem('sdq-nickname')).toBe('ewerthon');
  });

  it('hides continue-session when there is no in_progress session', async () => {
    const listSessionsFn = vi.fn().mockResolvedValue([]);
    mountProblemLibrary(
      container,
      {
        onSelect: () => undefined,
        onContinueSession: () => undefined,
        listSessionsFn,
        getNickname: () => 'alice',
      },
      storage,
    );

    await vi.waitFor(() => {
      expect(listSessionsFn).toHaveBeenCalled();
    });
    expect(container.querySelector('[data-testid="continue-session"]')?.hidden).toBe(true);
  });

  it('shows maintenance banner and blocks new session start', () => {
    const onSelect = vi.fn();
    mountProblemLibrary(
      container,
      {
        onSelect,
        edgeFlags: {
          maintenance: true,
          newProblemIds: [],
          bannerText: 'Down for maintenance',
        },
      },
      storage,
    );

    const banner = container.querySelector('[data-testid="library-edge-banner"]') as HTMLElement;
    expect(banner.hidden).toBe(false);
    expect(banner.textContent).toContain('Down for maintenance');

    const study = container.querySelector(
      '[data-testid="problem-study-url-shortener"]',
    ) as HTMLElement;
    expect(study.getAttribute('aria-disabled')).toBe('true');
    study.click();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('reflects newProblemIds badge and bannerText when present', () => {
    mountProblemLibrary(
      container,
      {
        onSelect: () => undefined,
        edgeFlags: {
          maintenance: false,
          newProblemIds: ['url-shortener'],
          bannerText: 'Fresh problems landed',
        },
      },
      storage,
    );

    const banner = container.querySelector('[data-testid="library-edge-banner"]') as HTMLElement;
    expect(banner.hidden).toBe(false);
    expect(banner.textContent).toContain('Fresh problems landed');
    expect(
      container.querySelector('[data-testid="library-new-badge-url-shortener"]'),
    ).toBeTruthy();

    const study = container.querySelector(
      '[data-testid="problem-study-url-shortener"]',
    ) as HTMLElement;
    expect(study.getAttribute('aria-disabled')).toBe('false');
  });

  it('fail-open when edge config loader rejects — app stays playable', async () => {
    const onSelect = vi.fn();
    mountProblemLibrary(
      container,
      {
        onSelect,
        loadEdgeFlagsFn: async () => {
          throw new Error('unreachable');
        },
      },
      storage,
    );

    await vi.waitFor(() => {
      const study = container.querySelector(
        '[data-testid="problem-study-url-shortener"]',
      ) as HTMLElement;
      expect(study.getAttribute('aria-disabled')).toBe('false');
    });

    container
      .querySelector<HTMLButtonElement>('[data-testid="problem-study-url-shortener"]')!
      .click();
    expect(onSelect).toHaveBeenCalledWith({ problemId: 'url-shortener', mode: 'study' });
  });
});

function librarySetHardAndClick(container: ParentNode): void {
  container.querySelector<HTMLButtonElement>('[data-testid="library-filter-hard"]')?.click();
  container
    .querySelector<HTMLButtonElement>('[data-testid="problem-study-delivery-app"]')
    ?.click();
}
