import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROGUE_START_GRAPH } from '@sdq/shared';
import { setLocale } from '../i18n/locale';
import { PALETTE_DROP_EVENT } from '../ui/palette';
import { mountPhaseNavigation, type PhaseNavigation } from '../session/phase-navigation';
import { getGraph, getSession, resetSessionStore, setGraph } from '../session/session-store';
import { initGameState } from '../test-hook';
import { createRogueController, type RogueController } from './rogue-controller';
import { loadStoredRun } from './rogue-storage';
import { DRAFT_STORAGE_KEY } from '../storage/keys';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

describe('Ultimato session on the canvas', () => {
  let container: HTMLDivElement;
  let storage: Storage;
  let nav: PhaseNavigation | null = null;
  const q = <T extends Element = HTMLElement>(sel: string): T | null => container.querySelector<T>(sel);
  const mount = (c: RogueController): PhaseNavigation => (nav = mountPhaseNavigation(container, { mode: 'rogue', problemId: '__sandbox__', rogue: c, storage }));

  beforeEach(() => {
    setLocale('pt-BR');
    resetSessionStore();
    initGameState();
    storage = memoryStorage();
    container = document.createElement('div');
    document.body.append(container);
  });

  afterEach(() => {
    nav?.destroy();
    nav = null;
    container.remove();
  });

  it('T16: opens on the canvas with the start drawing at the round load, titled by the run', () => {
    mount(createRogueController({ start: { kind: 'free', seed: 123 }, mode: 'rogue', storage }));
    expect(getSession()).toMatchObject({ mode: 'rogue', phase: 'canvas' });
    expect(getGraph().nodes.map((n) => n.id)).toEqual(ROGUE_START_GRAPH.nodes.map((n) => n.id));
    expect(getGraph().simulation?.rps).toBe(1000);
    expect(q('[data-testid="session-title"]')!.textContent).toBe('Ultimato · semente 123');
    expect(window.__GAME_STATE__.rogue).toMatchObject({ seed: 123, round: 1 });
  });

  it('has no Mentor, no Desastre and no Submeter: the run is not judged', () => {
    mount(createRogueController({ start: { kind: 'free', seed: 1 }, mode: 'rogue', storage }));
    expect(q('[data-testid="mentor-fab"]')).toBeNull();
    expect(q('[data-testid="chaos-lab-fab"]')).toBeNull();
    expect(q('[data-testid="submit-button"]')).toBeNull();
    expect(q('[data-testid="live-metrics-fab"]')).not.toBeNull();
  });

  it('keeps the drawing in progress in the saved run, never in the lab draft', () => {
    mount(createRogueController({ start: { kind: 'free', seed: 2 }, mode: 'rogue', storage }));
    const g = getGraph();
    setGraph({ ...g, nodes: g.nodes.map((n) => (n.id === 'app' ? { ...n, replicas: 4 } : n)) });
    expect(loadStoredRun(storage)?.draft?.nodes.find((n) => n.id === 'app')?.replicas).toBe(4);
    expect(storage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
  });

  it('Speedrun never mounts the Ultimato', () => {
    nav = mountPhaseNavigation(container, { mode: 'speedrun', storage });
    expect(window.__GAME_STATE__.rogue ?? null).toBeNull();
    expect(q('[data-testid="rogue-hud"]')).toBeNull();
  });
});

describe('Ultimato session: restricted Grimório (T17)', () => {
  let container: HTMLDivElement;
  let nav: PhaseNavigation | null = null;
  beforeEach(() => {
    setLocale('pt-BR');
    resetSessionStore();
    initGameState();
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => {
    nav?.destroy();
    nav = null;
    container.remove();
  });

  it('a locked type dropped on the canvas by any path never reaches it and the player is told why', () => {
    const canvas = document.createElement('div');
    container.append(canvas);
    const storage = memoryStorage();
    nav = mountPhaseNavigation(container, { mode: 'rogue', problemId: '__sandbox__', canvas, storage, rogue: createRogueController({ start: { kind: 'free', seed: 11 }, mode: 'rogue', storage }) });
    const reached = vi.fn();
    canvas.addEventListener(PALETTE_DROP_EVENT, reached);
    canvas.dispatchEvent(new CustomEvent(PALETTE_DROP_EVENT, { detail: { type: 'cache_redis', clientX: 10, clientY: 10 }, bubbles: true }));
    expect(reached).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="rogue-locked-refused"]')!.textContent).toContain('Cache está bloqueada nesta corrida');
    canvas.dispatchEvent(new CustomEvent(PALETTE_DROP_EVENT, { detail: { type: 'app_server', clientX: 10, clientY: 10 }, bubbles: true }));
    expect(reached).toHaveBeenCalledTimes(1);
  });

  it('the Grimório shows the run locks', () => {
    const storage = memoryStorage();
    nav = mountPhaseNavigation(container, { mode: 'rogue', problemId: '__sandbox__', storage, rogue: createRogueController({ start: { kind: 'free', seed: 12 }, mode: 'rogue', storage }) });
    expect(container.querySelector('.sdq-palette__browse [data-component-type="cache_redis"]')!.getAttribute('aria-disabled')).toBe('true');
    expect(container.querySelector('.sdq-palette__browse [data-component-type="sql_db"]')!.hasAttribute('aria-disabled')).toBe(false);
  });
});
