import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSession, resetSessionStore } from '../session/session-store';
import { mountMentorPanel } from './mentor-panel';
import type { VaultClient, VaultState } from '../mentor/byok/vault-client';

function fakeVault(reply = '{"title":"Sua IA","body":"Olhe o Postgres."}') {
  let state: VaultState = { active: false, locked: false, provider: null, model: null };
  const listeners: Array<(s: VaultState) => void> = [];
  const ask = vi.fn<VaultClient['ask']>(async () => reply);
  const client: VaultClient = {
    frame: document.createElement('iframe'),
    state: () => state,
    onState: (l) => void listeners.push(l),
    setLocale: () => undefined,
    ask,
    destroy: () => undefined,
  };
  return {
    mount: (container: HTMLElement) => {
      container.append(client.frame);
      return client;
    },
    ask,
    activate() {
      state = { active: true, locked: false, provider: 'openai', model: 'model-x' };
      listeners.forEach((l) => l(state));
    },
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
        mountVaultFn: fakeVault().mount,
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

  it('uses the vault for actions and free questions once a key is active, and never sees the key', async () => {
    resetSessionStore();
    createSession('__sandbox__', 'sandbox');
    host = document.createElement('div');
    document.body.append(host);
    const askMentorFn = vi.fn();
    const vault = fakeVault();
    const panel = mountMentorPanel(host, { getFindings: () => [], askMentorFn, mountVaultFn: vault.mount });
    const q = <T extends HTMLElement>(id: string) => panel.root.querySelector(`[data-testid="${id}"]`) as T;

    q<HTMLTextAreaElement>('mentor-question').value = 'Por que o p99 subiu?';
    q<HTMLButtonElement>('mentor-ask').click();
    expect(vault.ask).not.toHaveBeenCalled();
    expect(q('mentor-own-status').textContent).toMatch(/sua IA|your own AI/i);
    expect(panel.root.querySelector('input[type="password"]')).toBeNull();

    vault.activate();
    expect(q('mentor-own-status').dataset.active).toBe('true');

    q<HTMLButtonElement>('mentor-ask').click();
    await flush();
    await flush();
    expect(vault.ask).toHaveBeenCalledTimes(1);
    expect(vault.ask.mock.calls[0]![0]).toContain('Por que o p99 subiu?');
    expect(q('mentor-result-title').textContent).toBe('Sua IA');

    q<HTMLButtonElement>('mentor-action-hint').click();
    await flush();
    expect(vault.ask).toHaveBeenCalledTimes(2);
    expect(askMentorFn).not.toHaveBeenCalled();
    panel.destroy();
  });
});
