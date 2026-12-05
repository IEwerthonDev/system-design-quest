import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bootstrapApp, clearAppUi } from './bootstrap';
import { completeOnboardingExperienced, resetPreferences } from './storage/preferences';

vi.mock('./session/phase-navigation', () => ({
  mountPhaseNavigation: vi.fn(() => ({
    root: document.createElement('div'),
    sync: vi.fn(),
    destroy: vi.fn(),
  })),
}));

vi.mock('./ui/problem-library', () => ({
  mountProblemLibrary: vi.fn(({ onSelect }) => {
    const root = document.createElement('div');
    root.setAttribute('data-testid', 'library-mock');
    return { root, setFilter: vi.fn(), getFilter: vi.fn(() => 'all' as const) };
  }),
}));

import { mountPhaseNavigation } from './session/phase-navigation';
import { mountProblemLibrary } from './ui/problem-library';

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

describe('bootstrapApp', () => {
  let container: HTMLDivElement;
  let storage: MemoryStorage;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    storage = new MemoryStorage();
    resetPreferences(storage);
    vi.clearAllMocks();
  });

  afterEach(() => {
    container.remove();
  });

  it('preserves the blueprint host when clearing UI chrome', () => {
    const host = document.createElement('div');
    host.id = 'blueprint-root';
    const chrome = document.createElement('div');
    chrome.setAttribute('data-testid', 'chrome');
    container.append(host, chrome);

    clearAppUi(container, host);

    expect(container.contains(host)).toBe(true);
    expect(container.querySelector('[data-testid="chrome"]')).toBeNull();
  });

  it('opens the problem library as home once the intro was seen', () => {
    storage.setItem('sdq-intro-seen', '1');
    bootstrapApp(container, null, { storage });
    expect(mountProblemLibrary).toHaveBeenCalled();
    expect(mountPhaseNavigation).not.toHaveBeenCalled();
  });

  it('opens problem library for returning users', () => {
    completeOnboardingExperienced(storage);
    bootstrapApp(container, null, { storage });

    expect(mountProblemLibrary).toHaveBeenCalled();
    expect(mountPhaseNavigation).not.toHaveBeenCalled();
  });

  it('does not mount global settings on the library screen', () => {
    bootstrapApp(container, null, { storage });
    expect(container.querySelector('[data-testid="settings-open"]')).toBeNull();
  });

  it('restores shared architecture from URL hash without opening library', async () => {
    const { encodeShare } = await import('./share/codec');
    const encoded = encodeShare({
      v: 1,
      problemId: 'url-shortener',
      graph: {
        nodes: [
          {
            id: 'shared-1',
            type: 'app_server',
            label: 'App',
            position: { x: 0, y: 0, z: 0 },
          },
        ],
        edges: [],
      },
    });
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) {
      return;
    }

    bootstrapApp(container, null, {
      storage,
      location: { hash: `#${encoded.hash}` } as Location,
    });

    expect(mountPhaseNavigation).toHaveBeenCalledWith(
      container,
      expect.objectContaining({
        problemId: 'url-shortener',
        designSession: expect.objectContaining({
          problemId: 'url-shortener',
          playerNickname: '',
          graph: expect.objectContaining({
            nodes: [expect.objectContaining({ id: 'shared-1' })],
          }),
        }),
      }),
    );
    expect(mountProblemLibrary).not.toHaveBeenCalled();
  });

  it('ignores malformed share hash and shows library', () => {
    bootstrapApp(container, null, {
      storage,
      location: { hash: '#sdq1.not-valid!!!' } as Location,
    });
    expect(mountProblemLibrary).toHaveBeenCalled();
    expect(mountPhaseNavigation).not.toHaveBeenCalled();
  });

  it('warns, clears the hash and opens the library for a link with an unknown component type', () => {
    const json = JSON.stringify({
      v: 1,
      problemId: 'url-shortener',
      graph: { nodes: [{ id: 'x', type: 'quantum_db', label: 'X', position: { x: 0, y: 0, z: 0 } }], edges: [] },
    });
    const hash = `#sdq1.${Buffer.from(json).toString('base64').replace(/=+$/g, '')}`;
    const replaceState = vi.fn();

    bootstrapApp(container, null, {
      storage,
      location: { hash, pathname: '/', search: '' } as Location,
      history: { replaceState },
    });

    expect(mountPhaseNavigation).not.toHaveBeenCalled();
    expect(mountProblemLibrary).toHaveBeenCalled();
    expect(replaceState).toHaveBeenCalledWith(null, '', '/');
    expect(container.querySelector('[data-testid="share-invalid-notice"]')?.textContent).toMatch(/link/i);
  });

  it('falls back to the library when a shared problem no longer exists', () => {
    const json = JSON.stringify({ v: 1, problemId: 'gone-problem', graph: { nodes: [], edges: [] } });
    const hash = `#sdq1.${Buffer.from(json).toString('base64').replace(/=+$/g, '')}`;
    const replaceState = vi.fn();
    bootstrapApp(container, null, { storage, location: { hash, pathname: '/', search: '' } as Location, history: { replaceState } });
    expect(mountProblemLibrary).toHaveBeenCalled();
    expect(replaceState).toHaveBeenCalled();
    expect(container.querySelector('[data-testid="share-invalid-notice"]')).not.toBeNull();
  });

  it('clears a valid share hash after opening it so a reload does not reopen it', async () => {
    const { encodeShare } = await import('./share/codec');
    const encoded = encodeShare({ v: 1, problemId: 'url-shortener', graph: { nodes: [], edges: [] } });
    if (!encoded.ok) throw new Error('encode failed');
    const replaceState = vi.fn();
    bootstrapApp(container, null, {
      storage,
      location: { hash: `#${encoded.hash}`, pathname: '/', search: '' } as Location,
      history: { replaceState },
    });
    expect(mountPhaseNavigation).toHaveBeenCalled();
    expect(replaceState).toHaveBeenCalledWith(null, '', '/');
  });

  it('offers to resume a local draft from the library', async () => {
    const { DRAFT_STORAGE_KEY } = await import('./session/draft');
    storage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify({
        v: 1,
        sessionId: 's1',
        problemId: 'url-shortener',
        mode: 'study',
        phase: 'canvas',
        requirements: { functional: [], nonFunctional: [] },
        graph: { nodes: [{ id: 'a', type: 'app_server', label: 'A', position: { x: 0, y: 0 } }], edges: [] },
        elapsedMs: 1000,
        savedAt: 1,
      }),
    );
    bootstrapApp(container, null, { storage });
    const callbacks = vi.mocked(mountProblemLibrary).mock.calls[0]![1];
    expect(callbacks.getLocalDraft?.()).toMatchObject({ problemId: 'url-shortener', phase: 'canvas' });
    callbacks.onResumeDraft?.();
    expect(mountPhaseNavigation).toHaveBeenCalledWith(
      container,
      expect.objectContaining({ problemId: 'url-shortener', draft: expect.objectContaining({ sessionId: 's1' }) }),
    );
  });

  it('opens the URL shortener in guided mode when the tutorial is chosen', () => {
    storage.setItem('sdq-intro-seen', '1');
    bootstrapApp(container, null, { storage });
    const callbacks = vi.mocked(mountProblemLibrary).mock.calls[0]![1];
    callbacks.onSelect({ problemId: 'url-shortener', mode: 'study', guided: true });
    expect(mountPhaseNavigation).toHaveBeenCalledWith(
      container,
      expect.objectContaining({ problemId: 'url-shortener', guidedMode: true }),
    );
  });

  it('shows a not-found screen for unknown paths and goes home from it', () => {
    const replaceState = vi.fn();
    bootstrapApp(container, null, {
      storage,
      location: { hash: '', pathname: '/does-not-exist', search: '' } as Location,
      history: { replaceState },
    });
    expect(container.querySelector('[data-testid="not-found"]')).not.toBeNull();
    expect(mountProblemLibrary).not.toHaveBeenCalled();

    container.querySelector<HTMLButtonElement>('[data-testid="not-found-home"]')!.click();
    expect(replaceState).toHaveBeenCalledWith(null, '', '/');
    expect(container.querySelector('[data-testid="not-found"]')).toBeNull();
    expect(mountProblemLibrary).toHaveBeenCalled();
  });

  it('serves the library for the app root and index.html', () => {
    storage.setItem('sdq-intro-seen', '1');
    for (const pathname of ['/', '/index.html']) {
      vi.mocked(mountProblemLibrary).mockClear();
      bootstrapApp(container, null, { storage, location: { hash: '', pathname, search: '' } as Location });
      expect(mountProblemLibrary).toHaveBeenCalled();
    }
  });

  it('first visit shows the landing; "Jogar agora, sem login" remembers it and opens the board', () => {
    const replaceState = vi.fn();
    bootstrapApp(container, null, {
      storage,
      location: { hash: '', pathname: '/', search: '' } as Location,
      history: { replaceState },
    });
    expect(container.querySelector('[data-testid="landing"]')).not.toBeNull();
    expect(mountProblemLibrary).not.toHaveBeenCalled();
    container.querySelector<HTMLButtonElement>('[data-testid="landing-play-guest"]')!.click();
    expect(storage.getItem('sdq-intro-seen')).toBe('1');
    expect(container.querySelector('[data-testid="landing"]')).toBeNull();
    expect(mountProblemLibrary).toHaveBeenCalled();
  });

  it('second visit skips the landing; /?intro=1 reopens it', () => {
    storage.setItem('sdq-intro-seen', '1');
    bootstrapApp(container, null, { storage, location: { hash: '', pathname: '/', search: '' } as Location });
    expect(container.querySelector('[data-testid="landing"]')).toBeNull();
    container.replaceChildren();
    bootstrapApp(container, null, { storage, location: { hash: '', pathname: '/', search: '?intro=1' } as Location });
    expect(container.querySelector('[data-testid="landing"]')).not.toBeNull();
  });
});
