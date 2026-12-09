import { getLocale } from '../i18n/locale';
import { getGameState } from '../test-hook';
import { markFollowXFollowed } from './follow-x-rule';
import { scheduleFollowX, type FollowXState } from './follow-x-schedule';

/** Os e2e antigos rodam com `VITE_FOLLOW_X=off` (playwright.config); os do convite ligam com esta chave. */
export const FOLLOW_X_E2E_KEY = 'sdq-follow-x-e2e';

const BLOCKERS = '[role="dialog"], [role="alertdialog"], [aria-modal="true"], [data-testid="combat-intro"], .sdq-app-notice';

function visible(el: HTMLElement): boolean {
  return !el.closest('[hidden], [inert], [data-follow-x]') && el.getClientRects().length > 0;
}

function publish(state: FollowXState): void {
  getGameState().followX = state;
}

/** Liga o convite "me segue no X" (AD-127) em qualquer página: landing, Quadro, Ultimato e link compartilhado. */
export function startFollowX(storage: Storage | undefined, disabled: boolean): void {
  try {
    if (disabled && storage?.getItem(FOLLOW_X_E2E_KEY) !== 'on') {
      publish({ open: false, reason: 'disabled' });
      return;
    }
  } catch {
    publish({ open: false, reason: 'storage-unavailable' });
    return;
  }
  /* arraste em andamento: algum ponteiro apertado */
  const pointers = new Set<number>();
  const down = (ev: PointerEvent): void => void pointers.add(ev.pointerId);
  const up = (ev: PointerEvent): void => void pointers.delete(ev.pointerId);
  window.addEventListener('pointerdown', down, true);
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', up, true);

  scheduleFollowX({
    storage,
    now: () => new Date(),
    every: (fn, ms) => {
      const id = setInterval(fn, ms);
      return () => clearInterval(id);
    },
    isShared: () => location.pathname.startsWith('/play') && new URLSearchParams(location.search).has('d'),
    isBusy: () => {
      if (pointers.size > 0 || document.visibilityState === 'hidden') return true;
      const gs = window.__GAME_STATE__;
      if (gs?.tour?.open || gs?.rogue?.status === 'wave' || gs?.boss?.status === 'fighting') return true;
      return [...document.querySelectorAll<HTMLElement>(BLOCKERS)].some(visible);
    },
    open: () =>
      import('./follow-x-modal').then(
        (m) =>
          new Promise<{ followed: boolean }>((resolve) => {
            window.removeEventListener('pointerdown', down, true);
            window.removeEventListener('pointerup', up, true);
            window.removeEventListener('pointercancel', up, true);
            m.openFollowXModal({
              locale: getLocale() === 'en' ? 'en' : 'pt-BR',
              onFollow: () => markFollowXFollowed(storage, new Date()),
              onClose: (followed) => resolve({ followed }),
            });
          }),
      ),
    publish,
  });
}
