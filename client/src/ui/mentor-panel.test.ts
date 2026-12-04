import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSession, resetSessionStore } from '../session/session-store';
import { mountMentorPanel } from './mentor-panel';
import type { KeyVault } from '../mentor/byok/key-vault';
import type { ByokConfig } from '../mentor/byok/providers';

function memoryVault(initial: ByokConfig | null = null): KeyVault {
  let stored = initial;
  return {
    load: async () => stored,
    save: async (c) => {
      stored = c;
    },
    clear: async () => {
      stored = null;
    },
    isRemembered: () => false,
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('mentor-panel', () => {
  let host: HTMLElement;

  afterEach(() => {
    host?.remove();
    resetSessionStore();
  });

  function mount(askMentorFn = vi.fn().mockResolvedValue({
    action: 'bottlenecks',
    title: 'Bottlenecks',
    body: 'DB is hot',
  })) {
    resetSessionStore();
    createSession('__sandbox__', 'sandbox');
    host = document.createElement('div');
    document.body.append(host);
    return {
      panel: mountMentorPanel(host, {
        getFindings: () => [],
        askMentorFn,
      }),
      askMentorFn,
    };
  }

  it('starts collapsed with FAB visible and panel non-blocking', () => {
    const { panel } = mount();
    expect(panel.isOpen()).toBe(false);
    expect(host.querySelector('[data-testid="mentor-fab"]')).toBeTruthy();
    expect(panel.root.classList.contains('sdq-mentor--collapsed')).toBe(true);
    const css = document.getElementById('sdq-mentor-styles')?.textContent ?? '';
    expect(css).toMatch(/\.sdq-mentor--collapsed[\s\S]*pointer-events:\s*none/);
    panel.destroy();
  });

  it('stacks Mentor FAB on the right edge slot 1 with guideline polish', () => {
    const { panel } = mount();
    const css = document.getElementById('sdq-mentor-styles')?.textContent ?? '';
    expect(css).toMatch(/\.sdq-mentor-fab[\s\S]*right:\s*var\(--sdq-fab-stack-inset/);
    expect(css).toContain('1 * (var(--sdq-fab-stack-size');
    expect(css).toContain('overscroll-behavior: contain');
    expect(css).toContain('prefers-reduced-motion: reduce');
    panel.destroy();
  });

  it('opens via FAB and closes via collapse and backdrop', () => {
    const { panel } = mount();
    panel.fab.click();
    expect(panel.isOpen()).toBe(true);

    host.querySelector<HTMLButtonElement>('[data-testid="mentor-collapse"]')!.click();
    expect(panel.isOpen()).toBe(false);

    panel.fab.click();
    host.querySelector<HTMLElement>('[data-testid="mentor-backdrop"]')!.click();
    expect(panel.isOpen()).toBe(false);
    panel.destroy();
  });

  it('calls mentor API for bottlenecks action when open', async () => {
    const { panel, askMentorFn } = mount();
    panel.open();

    host.querySelector<HTMLButtonElement>('[data-testid="mentor-action-bottlenecks"]')!.click();
    await vi.waitFor(() => {
      expect(askMentorFn).toHaveBeenCalled();
    });
    expect(host.querySelector('[data-testid="mentor-result-body"]')?.textContent).toContain('DB is hot');
    panel.destroy();
  });

  it('destroy removes fab, backdrop, and panel', () => {
    const { panel } = mount();
    panel.destroy();
    expect(host.querySelector('[data-testid="mentor-panel"]')).toBeNull();
    expect(host.querySelector('[data-testid="mentor-fab"]')).toBeNull();
    expect(host.querySelector('[data-testid="mentor-backdrop"]')).toBeNull();
  });

  it('setVisible(false) collapses panel and hides FAB', () => {
    const { panel } = mount();
    panel.open();
    expect(panel.isOpen()).toBe(true);
    panel.setVisible(false);
    expect(panel.isOpen()).toBe(false);
    expect(panel.fab.hidden).toBe(true);
    expect(panel.root.hidden).toBe(true);
    panel.setVisible(true);
    expect(panel.root.hidden).toBe(false);
    expect(panel.isOpen()).toBe(false);
    expect(panel.fab.hidden).toBe(false);
    panel.destroy();
  });

  it('uses the player\'s own model for actions and free questions once a key is saved', async () => {
    resetSessionStore();
    createSession('__sandbox__', 'sandbox');
    host = document.createElement('div');
    document.body.append(host);
    const askMentorFn = vi.fn();
    const fetchFn = vi.fn(async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: '{"title":"Sua IA","body":"Olhe o Postgres."}' } }] }), { status: 200 }),
    );
    const panel = mountMentorPanel(host, { getFindings: () => [], askMentorFn, vault: memoryVault(), fetchFn: fetchFn as unknown as typeof fetch });
    await flush();
    const q = <T extends HTMLElement>(id: string) => panel.root.querySelector(`[data-testid="${id}"]`) as T;

    q<HTMLTextAreaElement>('mentor-question').value = 'Por que o p99 subiu?';
    q<HTMLButtonElement>('mentor-ask').click();
    expect(fetchFn).not.toHaveBeenCalled();
    expect(q('mentor-own-status').textContent).toMatch(/sua IA|your own AI/i);

    q<HTMLSelectElement>('mentor-own-provider').value = 'openai';
    q<HTMLSelectElement>('mentor-own-provider').dispatchEvent(new Event('change'));
    q<HTMLInputElement>('mentor-own-model').value = 'model-x';
    q<HTMLInputElement>('mentor-own-key').value = 'sk-test';
    (panel.root.querySelector('form') as HTMLFormElement).requestSubmit();
    await flush();
    expect(q('mentor-own-status').dataset.active).toBe('true');
    expect(q<HTMLInputElement>('mentor-own-key').value).toBe('');

    q<HTMLButtonElement>('mentor-ask').click();
    await flush();
    await flush();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect(JSON.parse(init.body as string).messages[0].content).toContain('Por que o p99 subiu?');
    expect(q('mentor-result-title').textContent).toBe('Sua IA');
    expect(askMentorFn).not.toHaveBeenCalled();
    panel.destroy();
  });

  it('rejects a key-less configuration with a clear message', async () => {
    resetSessionStore();
    createSession('__sandbox__', 'sandbox');
    host = document.createElement('div');
    document.body.append(host);
    const panel = mountMentorPanel(host, { getFindings: () => [], vault: memoryVault() });
    await flush();
    (panel.root.querySelector('form') as HTMLFormElement).requestSubmit();
    await flush();
    const status = panel.root.querySelector('[data-testid="mentor-own-status"]') as HTMLElement;
    expect(status.dataset.active).toBe('false');
    expect(status.textContent).toMatch(/chave|key/i);
    panel.destroy();
  });
});
