import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DRAFT_STORAGE_KEY,
  bindDraftAutosave,
  clearDraft,
  hasUnsavedWork,
  loadDraft,
} from './draft';
import {
  advancePhase,
  createSession,
  getSession,
  hydrateFromDraft,
  resetSessionStore,
  setGraph,
  setRequirements,
  subscribeSessionChanges,
} from './session-store';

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

const appNode = { id: 'app', type: 'app_server' as const, label: 'App', position: { x: 10, y: 20, z: 0 } };

describe('session draft', () => {
  let storage: MemoryStorage;
  let target: EventTarget;
  let clock: number;
  const now = () => clock;

  beforeEach(() => {
    vi.useFakeTimers();
    resetSessionStore();
    storage = new MemoryStorage();
    target = new EventTarget();
    clock = 1_000_000;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function bind(active = () => true) {
    return bindDraftAutosave({
      getSession,
      subscribe: subscribeSessionChanges,
      isActive: active,
      storage,
      debounceMs: 500,
      now,
      target: target as unknown as Window,
    });
  }

  it('saves problem, phase, graph, requirements and elapsed time after the debounce', () => {
    createSession('url-shortener', 'interview', {}, now);
    const autosave = bind();
    advancePhase();
    advancePhase();
    setRequirements({ functional: ['Encurtar uma URL longa'], nonFunctional: [] });
    advancePhase();
    clock += 42_000;
    setGraph({ nodes: [appNode], edges: [] });

    expect(storage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
    vi.advanceTimersByTime(500);

    const draft = loadDraft(storage);
    expect(draft).toMatchObject({
      problemId: 'url-shortener',
      mode: 'interview',
      phase: 'canvas',
      requirements: { functional: ['Encurtar uma URL longa'], nonFunctional: [] },
      elapsedMs: 42_000,
    });
    expect(draft?.graph.nodes.map((n) => n.id)).toEqual(['app']);
    autosave.dispose();
  });

  it('does not save a session without work', () => {
    createSession('url-shortener', 'study', {}, now);
    const autosave = bind();
    advancePhase();
    advancePhase();
    vi.advanceTimersByTime(1000);
    expect(loadDraft(storage)).toBeNull();
    autosave.dispose();
  });

  it('resumes a draft at the saved phase with the saved time', () => {
    createSession('url-shortener', 'interview', {}, now);
    const autosave = bind();
    advancePhase();
    advancePhase();
    advancePhase();
    clock += 30_000;
    setGraph({ nodes: [appNode], edges: [] });
    autosave.flush();
    const draft = loadDraft(storage)!;
    autosave.dispose();

    resetSessionStore();
    clock += 600_000;
    hydrateFromDraft(draft, {}, now);
    const session = getSession()!;
    expect(session.phase).toBe('canvas');
    expect(session.graph.nodes).toHaveLength(1);
    expect(clock - session.startedAt).toBe(30_000);
  });

  it('drops the draft once the session reaches the result', () => {
    createSession('url-shortener', 'study', {}, now);
    const autosave = bind();
    advancePhase();
    advancePhase();
    advancePhase();
    setGraph({ nodes: [appNode], edges: [] });
    autosave.flush();
    expect(loadDraft(storage)).not.toBeNull();
    advancePhase();
    vi.advanceTimersByTime(500);
    expect(loadDraft(storage)).toBeNull();
    autosave.dispose();
  });

  it('closing the tab does not ask when the draft is already kept (or pending and written on the way out)', () => {
    createSession('url-shortener', 'study', {}, now);
    const autosave = bind();
    const blank = new Event('beforeunload', { cancelable: true });
    target.dispatchEvent(blank);
    expect(blank.defaultPrevented).toBe(false);

    advancePhase();
    advancePhase();
    advancePhase();
    setGraph({ nodes: [appNode], edges: [] });
    expect(hasUnsavedWork(getSession())).toBe(true);
    /* mudança ainda no debounce: grava na saída e não pergunta */
    const pending = new Event('beforeunload', { cancelable: true });
    target.dispatchEvent(pending);
    expect(pending.defaultPrevented).toBe(false);
    expect(loadDraft(storage)?.graph.nodes).toHaveLength(1);

    vi.advanceTimersByTime(1000);
    const saved = new Event('beforeunload', { cancelable: true });
    target.dispatchEvent(saved);
    expect(saved.defaultPrevented).toBe(false);
    autosave.dispose();
  });

  it('closing the tab asks when the latest write failed, and stops asking once a write succeeds', () => {
    createSession('url-shortener', 'study', {}, now);
    const autosave = bind();
    advancePhase();
    advancePhase();
    advancePhase();
    const setItem = vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    setGraph({ nodes: [appNode], edges: [] });
    vi.advanceTimersByTime(1000);
    const failed = new Event('beforeunload', { cancelable: true });
    target.dispatchEvent(failed);
    expect(failed.defaultPrevented).toBe(true);

    setItem.mockRestore();
    const recovered = new Event('beforeunload', { cancelable: true });
    target.dispatchEvent(recovered);
    expect(recovered.defaultPrevented).toBe(false);
    expect(loadDraft(storage)).not.toBeNull();
    autosave.dispose();
  });

  it('ignores corrupted or unknown drafts', () => {
    storage.setItem(DRAFT_STORAGE_KEY, '{"v":1,"problemId":"nope"}');
    expect(loadDraft(storage)).toBeNull();
    expect(storage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
    storage.setItem(DRAFT_STORAGE_KEY, 'not json');
    expect(loadDraft(storage)).toBeNull();
    clearDraft(storage);
  });

  it('stops saving once its screen is gone', () => {
    createSession('url-shortener', 'study', {}, now);
    let active = true;
    bind(() => active);
    active = false;
    advancePhase();
    advancePhase();
    advancePhase();
    setGraph({ nodes: [appNode], edges: [] });
    vi.advanceTimersByTime(1000);
    expect(loadDraft(storage)).toBeNull();
  });

  it('an interview draft resumes with its time; a draft with an unknown mode (the retired speedrun) is dropped', () => {
    storage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify({
        v: 1,
        sessionId: 'old',
        problemId: 'url-shortener',
        mode: 'interview',
        phase: 'canvas',
        requirements: { functional: [], nonFunctional: [] },
        graph: { nodes: [appNode], edges: [] },
        elapsedMs: 120_000,
        savedAt: 1,
      }),
    );
    expect(loadDraft(storage)).toMatchObject({ mode: 'interview', elapsedMs: 120_000 });
    storage.setItem(DRAFT_STORAGE_KEY, storage.getItem(DRAFT_STORAGE_KEY)!.replace('"interview"', '"speedrun"'));
    expect(loadDraft(storage)).toBeNull();
    expect(storage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
  });
});

