import { t } from '../i18n/t';

function injectStyles(): void {
  if (document.getElementById('sdq-combat-intro-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-combat-intro-styles';
  style.textContent = `
    .sdq-combat-intro { position: fixed; left: 50%; bottom: calc(76px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 60; width: min(520px, calc(100vw - 24px)); box-sizing: border-box; display: grid; gap: 8px; padding: 14px 16px; border: 1px solid var(--g-hot); border-radius: var(--g-r-panel, 6px); background: var(--g-crypt, #120d18); color: var(--g-bone); box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(0,0,0,0.4); font: 400 14px/1.45 var(--g-font-body); }
    .sdq-combat-intro[data-calm="true"] { border-color: var(--g-line-gold, var(--g-line-rune)); }
    .sdq-combat-intro__title { margin: 0; font: 700 20px var(--g-font-display); color: var(--g-hot); }
    .sdq-combat-intro[data-calm="true"] .sdq-combat-intro__title { color: var(--g-parchment, var(--g-bone)); }
    .sdq-combat-intro__body { margin: 0; color: var(--g-ash); }
    .sdq-combat-intro__go { justify-self: end; min-height: var(--g-touch, 44px); padding: 0 18px; border: 0; border-radius: var(--g-r-ctl, 4px); background: var(--g-parchment, #e9dcc0); color: var(--g-ink, #111); font: 700 14px var(--g-font-body); cursor: pointer; }
    .sdq-combat-intro__go:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: 2px; }
    @media (prefers-reduced-motion: no-preference) { .sdq-combat-intro { animation: sdq-combat-in 260ms ease-out; } }
    @keyframes sdq-combat-in { from { opacity: 0; transform: translate(-50%, 12px); } to { opacity: 1; transform: translate(-50%, 0); } }
  `;
  document.head.append(style);
}

export interface CombatIntroOptions {
  /** Title in the display font; null for the calm version (empty canvas). */
  title: string | null;
  body: string;
  timeoutMs?: number;
  /** Runs once the card leaves on "Bora" or on its own. */
  onClose?: () => void;
}

/** First words of a quick mission (AD-114): what is burning and where to start. Closes itself, or on "Bora". */
export function showCombatIntro(host: HTMLElement, opts: CombatIntroOptions): HTMLElement {
  injectStyles();
  host.querySelector('[data-testid="combat-intro"]')?.remove();
  const root = document.createElement('section');
  root.className = 'sdq-combat-intro';
  root.setAttribute('role', 'status');
  root.setAttribute('data-testid', 'combat-intro');
  root.setAttribute('data-overlay-card', '');
  root.dataset.calm = String(opts.title == null);
  if (opts.title) {
    const title = document.createElement('h2');
    title.className = 'sdq-combat-intro__title';
    title.textContent = opts.title;
    root.append(title);
  }
  const body = document.createElement('p');
  body.className = 'sdq-combat-intro__body';
  body.textContent = opts.body;
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'sdq-combat-intro__go';
  go.setAttribute('data-testid', 'combat-intro-close');
  go.textContent = t('combat.close');
  let timer: number | null = null;
  const close = (): void => {
    if (timer != null) window.clearTimeout(timer);
    if (!root.isConnected) return;
    root.remove();
    opts.onClose?.();
  };
  go.addEventListener('click', close);
  root.append(body, go);
  host.append(root);
  if (opts.timeoutMs) timer = window.setTimeout(close, opts.timeoutMs);
  return root;
}
