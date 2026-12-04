import { t } from '../i18n/t';

const STYLE_ID = 'sdq-not-found-styles';

export const KNOWN_APP_PATHS = new Set(['', '/', '/index.html']);

export function isKnownAppPath(pathname: string | undefined): boolean {
  return pathname == null || KNOWN_APP_PATHS.has(pathname);
}

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .sdq-not-found {
      position: fixed;
      inset: 0;
      z-index: 40;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: var(--sdq-bg, #060509);
      color: var(--sdq-text, #f4f4f5);
      font-family: var(--sdq-font, system-ui, sans-serif);
    }
    .sdq-not-found__card { max-width: 420px; text-align: center; }
    .sdq-not-found__title { margin: 0 0 8px; font-size: 22px; }
    .sdq-not-found__body { margin: 0 0 20px; color: var(--sdq-text-muted, #a1a1aa); }
    .sdq-not-found__home {
      min-height: 44px;
      padding: 10px 16px;
      border-radius: var(--sdq-radius-sm, 6px);
      border: 1px solid var(--sdq-accent-border, rgba(167, 127, 240, 0.35));
      background: var(--sdq-accent-muted, rgba(167, 127, 240, 0.15));
      color: var(--sdq-text, #f4f4f5);
      font: 600 14px var(--sdq-font, system-ui, sans-serif);
      cursor: pointer;
    }
  `;
  document.head.append(style);
}

export function mountNotFound(container: HTMLElement, onHome: () => void): HTMLElement {
  ensureStyles();
  const root = document.createElement('main');
  root.className = 'sdq-not-found';
  root.setAttribute('data-testid', 'not-found');
  const card = document.createElement('div');
  card.className = 'sdq-not-found__card';
  const title = document.createElement('h1');
  title.className = 'sdq-not-found__title';
  title.textContent = t('notFound.title');
  const body = document.createElement('p');
  body.className = 'sdq-not-found__body';
  body.textContent = t('notFound.body');
  const home = document.createElement('button');
  home.type = 'button';
  home.className = 'sdq-not-found__home';
  home.setAttribute('data-testid', 'not-found-home');
  home.textContent = t('notFound.home');
  home.addEventListener('click', onHome);
  card.append(title, body, home);
  root.append(card);
  container.append(root);
  home.focus();
  return root;
}
