import { FOLLOW_X_HANDLE, FOLLOW_X_URL } from './follow-x-rule';

/** Textos do convite (AD-127). `follow-x-copy.test` confere a paridade PT/EN. */
export const FOLLOW_X_COPY = {
  'pt-BR': {
    title: 'Curtiu o grimório?',
    body: 'Eu posto no X os bastidores deste jogo, system design e humor de dev. Se curtiu, me acompanha por lá.',
    follow: `Seguir @${FOLLOW_X_HANDLE} no X`,
    later: 'Agora não',
    close: 'Fechar',
  },
  en: {
    title: 'Enjoying the grimoire?',
    body: 'I post behind the scenes of this game, system design and dev humor on X. If you liked it, follow along.',
    follow: `Follow @${FOLLOW_X_HANDLE} on X`,
    later: 'Not now',
    close: 'Close',
  },
} as const;

export type FollowXLocale = keyof typeof FOLLOW_X_COPY;

const STYLE_ID = 'sg-follow-x-styles';
const CSS = `
.sg-fx-backdrop {
  position: fixed; inset: 0; z-index: 8000; box-sizing: border-box;
  display: grid; place-items: center; padding: 16px;
  padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
  background: rgba(10, 8, 16, .74); overflow-y: auto;
}
.sg-fx {
  position: relative; box-sizing: border-box; width: min(420px, 100%); max-width: 100%;
  padding: 24px 20px 20px; display: grid; gap: 12px;
  background: var(--g-crypt, #120e18); color: var(--g-bone, #ede8f1);
  border: 1px solid var(--g-line-gold, #6e5a33); border-top: 3px solid var(--g-arcane, #c493ea);
  border-radius: var(--g-r-panel, 4px); box-shadow: 0 18px 48px rgba(0, 0, 0, .6);
  font: 500 15px/1.5 var(--g-font-body, 'Alegreya Sans', system-ui, sans-serif);
}
.sg-fx:focus { outline: none; }
.sg-fx__title { margin: 0; padding-right: 48px; font: 700 22px/1.2 var(--g-font-body, 'Alegreya Sans', system-ui, sans-serif); text-wrap: balance; }
.sg-fx__body { margin: 0; color: var(--g-ash, #b7aec2); text-wrap: pretty; }
.sg-fx__actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
.sg-fx__btn {
  box-sizing: border-box; min-height: 44px; padding: 10px 16px; border-radius: var(--g-r-ctl, 2px);
  font: 700 15px/1.2 var(--g-font-body, 'Alegreya Sans', system-ui, sans-serif); cursor: pointer; text-decoration: none;
  display: inline-flex; align-items: center; justify-content: center; text-align: center;
}
.sg-fx__follow { flex: 1 1 220px; background: var(--g-arcane-fill, #6a2c8c); color: var(--g-bone, #ede8f1); border: 1px solid var(--g-arcane, #c493ea); }
.sg-fx__follow:hover { background: var(--g-arcane-night, #3a1d4a); }
.sg-fx__later { flex: 0 1 auto; background: transparent; color: var(--g-ash, #b7aec2); border: 1px solid var(--g-line-iron, #3a3046); }
.sg-fx__later:hover { color: var(--g-bone, #ede8f1); border-color: var(--g-ash, #b7aec2); }
.sg-fx__close {
  position: absolute; top: 6px; right: 6px; width: 44px; height: 44px; padding: 0;
  display: grid; place-items: center; background: transparent; color: var(--g-ash, #b7aec2);
  border: 1px solid transparent; border-radius: var(--g-r-ctl, 2px); font: 400 26px/1 var(--g-font-body, system-ui, sans-serif); cursor: pointer;
}
.sg-fx__close:hover { color: var(--g-bone, #ede8f1); border-color: var(--g-line-iron, #3a3046); }
.sg-fx__btn:focus-visible, .sg-fx__close:focus-visible { outline: none; box-shadow: var(--g-focus, 0 0 0 2px #0a0810, 0 0 0 4px #e2c9f7); }
@media (prefers-reduced-motion: no-preference) {
  .sg-fx-backdrop { animation: sg-fx-fade .18s ease-out; }
  .sg-fx { animation: sg-fx-rise .22s var(--g-ease, ease-out); }
  @keyframes sg-fx-fade { from { opacity: 0; } }
  @keyframes sg-fx-rise { from { opacity: 0; transform: translateY(8px); } }
}
`;

export interface FollowXModalOptions {
  locale: FollowXLocale;
  /** Clicou em Seguir (o link abre em nova aba). */
  onFollow: () => void;
  onClose: (followed: boolean) => void;
}

const FOCUSABLE = 'a[href], button:not([disabled])';

/** Convite "me segue no X": modal com fundo esmaecido, foco preso, fecha no ×, clicando fora e com Esc. */
export function openFollowXModal(options: FollowXModalOptions): { close: () => void } {
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.append(style);
  }
  const copy = FOLLOW_X_COPY[options.locale] ?? FOLLOW_X_COPY['pt-BR'];
  const returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const backdrop = document.createElement('div');
  backdrop.className = 'sg-fx-backdrop';
  backdrop.setAttribute('data-testid', 'follow-x-backdrop');
  backdrop.dataset.followX = '';

  const dialog = document.createElement('section');
  dialog.className = 'sg-fx';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'sg-fx-title');
  dialog.setAttribute('aria-describedby', 'sg-fx-body');
  dialog.setAttribute('data-testid', 'follow-x-modal');
  dialog.tabIndex = -1;

  const title = document.createElement('h2');
  title.id = 'sg-fx-title';
  title.className = 'sg-fx__title';
  title.textContent = copy.title;
  const body = document.createElement('p');
  body.id = 'sg-fx-body';
  body.className = 'sg-fx__body';
  body.textContent = copy.body;

  const follow = document.createElement('a');
  follow.className = 'sg-fx__btn sg-fx__follow';
  follow.href = FOLLOW_X_URL;
  follow.target = '_blank';
  follow.rel = 'noopener noreferrer';
  follow.setAttribute('data-testid', 'follow-x-follow');
  follow.textContent = copy.follow;

  const later = document.createElement('button');
  later.type = 'button';
  later.className = 'sg-fx__btn sg-fx__later';
  later.setAttribute('data-testid', 'follow-x-later');
  later.textContent = copy.later;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'sg-fx__close';
  closeBtn.setAttribute('data-testid', 'follow-x-close');
  closeBtn.setAttribute('aria-label', copy.close);
  closeBtn.textContent = '×';

  const actions = document.createElement('div');
  actions.className = 'sg-fx__actions';
  actions.append(follow, later);
  dialog.append(closeBtn, title, body, actions);
  backdrop.append(dialog);
  document.body.append(backdrop);

  let closed = false;
  const close = (followed = false): void => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    backdrop.remove();
    if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
    options.onClose(followed);
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      close();
      return;
    }
    if (ev.key !== 'Tab') return;
    const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (items.length === 0) return;
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const active = document.activeElement;
    if (ev.shiftKey && (active === first || !dialog.contains(active))) {
      ev.preventDefault();
      last.focus();
    } else if (!ev.shiftKey && (active === last || !dialog.contains(active))) {
      ev.preventDefault();
      first.focus();
    }
  };
  /* captura: o Esc fecha o convite antes de chegar nos atalhos do canvas */
  document.addEventListener('keydown', onKey, true);
  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) close();
  });
  closeBtn.addEventListener('click', () => close());
  later.addEventListener('click', () => close());
  follow.addEventListener('click', () => {
    options.onFollow();
    close(true);
  });
  /* o foco entra no diálogo (o leitor de tela lê título e texto); o Tab segue para ×, Seguir e Agora não */
  dialog.focus({ preventScroll: true });

  return { close: () => close() };
}
