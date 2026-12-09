import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adoptViewerLocale, LOCALE_STORAGE_KEY, resetViewerLocale } from '../i18n/locale';
import { initGameState } from '../test-hook';
import { startFollowX } from './follow-x-boot';
import { FOLLOW_X_COPY } from './follow-x-modal';

/**
 * O convite do X no link compartilhado (carregado depois do load, 4e274da) abre no idioma de quem vê (AD-135):
 * o boot lê o idioma na hora de abrir, então vale o que o link adotou.
 */
async function openOnSharedLink(): Promise<string | null> {
  history.replaceState(null, '', '/play?d=abcDEF12');
  initGameState();
  startFollowX(localStorage, false);
  await vi.advanceTimersByTimeAsync(9_500);
  await vi.waitFor(() => expect(document.querySelector('[data-testid="follow-x-modal"]')).not.toBeNull());
  return document.querySelector('.sg-fx__title')?.textContent ?? null;
}

describe('convite do X no link: idioma de quem vê', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    localStorage.clear();
    resetViewerLocale();
  });
  afterEach(() => {
    document.querySelector<HTMLElement>('[data-testid="follow-x-close"]')?.click();
    document.body.replaceChildren();
    vi.useRealTimers();
    localStorage.clear();
    resetViewerLocale();
    history.replaceState(null, '', '/');
  });

  it('sdq-locale=en abre em EN', async () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
    adoptViewerLocale(localStorage, 'pt-BR');
    expect(await openOnSharedLink()).toBe(FOLLOW_X_COPY.en.title);
  });

  it('sem sdq-locale e navegador en-US abre em EN', async () => {
    adoptViewerLocale(localStorage, 'en-US');
    expect(await openOnSharedLink()).toBe(FOLLOW_X_COPY.en.title);
  });

  it('sem sdq-locale e navegador pt-BR abre em PT', async () => {
    adoptViewerLocale(localStorage, 'pt-BR');
    expect(await openOnSharedLink()).toBe(FOLLOW_X_COPY['pt-BR'].title);
  });
});
