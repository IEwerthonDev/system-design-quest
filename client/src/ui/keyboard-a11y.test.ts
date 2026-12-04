import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PALETTE_DROP_EVENT, mountPalette } from './palette';
import { mountLeaderboardPanel } from './leaderboard-panel';
import { mountPhaseNavigation } from '../session/phase-navigation';
import { resetSessionStore } from '../session/session-store';
import { clearAppUi } from '../bootstrap';

function press(target: EventTarget, key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

describe('keyboard access', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    resetSessionStore();
    container = document.createElement('div');
    document.body.append(container);
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it('adds a palette component with Enter or Space and moves between items with the arrows', () => {
    const canvas = document.createElement('div');
    container.append(canvas);
    const placed: string[] = [];
    canvas.addEventListener(PALETTE_DROP_EVENT, (event) => {
      placed.push((event as CustomEvent<{ type: string }>).detail.type);
    });
    const palette = mountPalette(container, { tier: 2, dropTarget: canvas });
    const items = [...palette.root.querySelectorAll<HTMLElement>('.sdq-palette__item')];

    expect(items[0]!.tabIndex).toBe(0);
    expect(items.slice(1).every((item) => item.tabIndex === -1)).toBe(true);
    expect(items[0]!.getAttribute('role')).toBe('button');

    items[0]!.focus();
    press(items[0]!, 'Enter');
    press(items[0]!, 'ArrowDown');
    expect(document.activeElement).toBe(items[1]);
    press(items[1]!, ' ');
    press(items[1]!, 'ArrowUp');
    expect(document.activeElement).toBe(items[0]);
    press(items[0]!, 'ArrowUp');
    expect(document.activeElement).toBe(items[items.length - 1]);

    expect(placed).toEqual([items[0]!.dataset.componentType, items[1]!.dataset.componentType]);
  });

  it('keeps the canvas out of the tab order outside the canvas phase', () => {
    const canvas = document.createElement('div');
    container.append(canvas);
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', canvas });
    expect(canvas.inert).toBe(true);
    expect(canvas.getAttribute('aria-hidden')).toBe('true');

    const sandboxHost = document.createElement('div');
    document.body.append(sandboxHost);
    const sandboxCanvas = document.createElement('div');
    sandboxHost.append(sandboxCanvas);
    mountPhaseNavigation(sandboxHost, { mode: 'sandbox', canvas: sandboxCanvas });
    expect(sandboxCanvas.inert).toBe(false);

    clearAppUi(sandboxHost, sandboxCanvas);
    expect(sandboxCanvas.inert).toBe(true);
  });

  it('closes the ranking with Escape and returns focus to the button that opened it', async () => {
    const trigger = document.createElement('button');
    container.append(trigger);
    trigger.focus();
    const ranking = mountLeaderboardPanel(container, {
      fetchLeaderboard: async (problemId) => ({ problemId, entries: [] }),
    });
    await ranking.show('url-shortener', 'URL Shortener');
    expect(ranking.root.hidden).toBe(false);

    press(document, 'Escape');

    expect(ranking.root.hidden).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });

  it('closes Settings, Mentor and the workload drawer with Escape and focuses their trigger', () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({}) }));
    mountPhaseNavigation(container, { mode: 'sandbox' });
    const q = <T extends HTMLElement>(id: string) => container.querySelector<T>(`[data-testid="${id}"]`)!;

    q('settings-open').click();
    expect(q('settings-panel').hidden).toBe(false);
    press(document, 'Escape');
    expect(q('settings-panel').hidden).toBe(true);
    expect(document.activeElement).toBe(q('settings-open'));

    q('mentor-fab').click();
    press(document, 'Escape');
    expect(q('mentor-panel').classList.contains('sdq-mentor--collapsed')).toBe(true);
    expect(document.activeElement).toBe(q('mentor-fab'));

    q('workload-fab').click();
    press(document, 'Escape');
    expect(q('workload-panel').classList.contains('sdq-workload--collapsed')).toBe(true);
    expect(document.activeElement).toBe(q('workload-fab'));
    vi.unstubAllGlobals();
  });
});
