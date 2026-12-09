import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../i18n/locale';
import type { SubmissionXp } from '@sdq/shared';
import { renderXpBox, showLevelUpNotice, xpPartsText } from './xp-box';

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

describe('caixa de XP do veredito com o XP do envio (AD-124)', () => {
  beforeEach(() => setLocale('pt-BR'));
  afterEach(() => {
    document.body.innerHTML = '';
  });

  const SUB: SubmissionXp = {
    total: 728,
    parts: { mission: 547, stars: 156, followUps: 0, estimate: 0, achievements: 25, other: 0 },
    totalBefore: 0,
    totalAfter: 728,
    achievements: ['first_seal'],
  };

  it('mostra o total do envio, a quebra só com as partes acima de zero e o nível depois das estrelas', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const outcome = { xpGained: 572, breakdown: [{ key: 'quest' as const, amount: 547 }, { key: 'achievement' as const, amount: 25, detail: 'first_seal' }], unlocked: ['first_seal' as const] };
    renderXpBox(host, outcome, SUB.totalAfter, { submission: SUB });
    expect(host.querySelector('[data-testid="result-xp-gained"]')!.textContent).toBe('+728 XP');
    expect(host.querySelector('[data-testid="result-xp-parts"]')!.textContent).toBe('+547 missão · +156 estrelas · +25 conquistas');
    const lines = [...host.querySelectorAll('[data-testid="result-xp-lines"] b')].map((b) => Number(b.textContent!.replace(/[^\d]/g, '')));
    expect(lines.reduce((a, b) => a + b, 0)).toBe(728);
    expect(host.querySelector('[role="progressbar"]')!.getAttribute('aria-valuenow')).toBe('728');
  });

  it('EN e sem partes zeradas', () => {
    expect(xpPartsText({ mission: 0, stars: 30, followUps: 20, estimate: 0, achievements: 0, other: 0 }, 'en')).toBe('+30 stars · +20 follow-ups');
  });
});
