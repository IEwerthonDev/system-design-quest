import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../i18n/locale';
import { showLevelUpNotice } from './xp-box';

describe('level-up notice', () => {
  beforeEach(() => setLocale('pt-BR'));
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('is an inline polite status in its host, never a fixed overlay', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const notice = showLevelUpNotice(host, 300);
    expect(notice.parentElement).toBe(host);
    expect(notice.getAttribute('role')).toBe('status');
    expect(notice.getAttribute('aria-live')).toBe('polite');
    expect(notice.textContent).toMatch(/^Subiu de nível: \d+ · /);
    const css = document.getElementById('sdq-xp-styles')?.textContent ?? '';
    const rule = css.match(/\.sdq-xp__levelup \{[^}]*\}/)?.[0] ?? '';
    expect(rule).not.toMatch(/position:\s*fixed/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{ \.sdq-xp__levelup \{ animation: none/);
  });

  it('closes with its labelled button and stays until then', () => {
    vi.useFakeTimers();
    const host = document.createElement('div');
    document.body.append(host);
    const onDismiss = vi.fn();
    showLevelUpNotice(host, 300, onDismiss);
    vi.advanceTimersByTime(10_000);
    const close = host.querySelector<HTMLButtonElement>('[data-testid="level-up-close"]')!;
    expect(close.getAttribute('aria-label')).toBe('Fechar');
    close.click();
    expect(host.querySelector('[data-testid="level-up-notice"]')).toBeNull();
    expect(onDismiss).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it('closes with Esc, unless a dialog is open on top', () => {
    const host = document.createElement('div');
    document.body.append(host);
    showLevelUpNotice(host, 300);
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    document.body.append(dialog);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(host.querySelector('[data-testid="level-up-notice"]')).not.toBeNull();
    dialog.remove();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(host.querySelector('[data-testid="level-up-notice"]')).toBeNull();
  });
});
