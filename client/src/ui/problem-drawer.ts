import { localizeProblem, type Problem } from '@sdq/shared';
import { getLocale, LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { t } from '../i18n/t';

export interface ProblemDrawer {
  root: HTMLElement;
  open(): void;
  close(): void;
  toggle(): void;
  isOpen(): boolean;
  destroy(): void;
}

function injectStyles(): void {
  if (document.getElementById('sdq-problem-drawer-styles')) {
    return;
  }
  const style = document.createElement('style');
  style.id = 'sdq-problem-drawer-styles';
  style.textContent = `
    .sdq-problem-tab {
      position: fixed;
      left: 0;
      top: 50%;
      transform: translateY(-50%);
      z-index: 22;
      width: var(--sdq-problem-tab-width, 32px);
      box-sizing: border-box;
      writing-mode: vertical-rl;
      text-orientation: mixed;
      background: var(--sdq-bg-elevated);
      color: var(--sdq-text-muted);
      border: 1px solid var(--sdq-border);
      border-left: none;
      border-radius: 0 var(--sdq-radius-sm) var(--sdq-radius-sm) 0;
      padding: 14px 8px;
      font: 700 12px var(--sdq-font);
      letter-spacing: 0.08em;
      cursor: pointer;
      touch-action: manipulation;
    }
    .sdq-problem-tab:hover {
      color: var(--sdq-text);
      border-color: var(--sdq-border-strong);
    }
    .sdq-problem-drawer {
      position: fixed;
      left: 0;
      top: 0;
      width: min(340px, 90vw);
      height: 100%;
      z-index: 21;
      background: var(--sdq-bg-elevated);
      border-right: 1px solid var(--sdq-border);
      color: var(--sdq-text);
      font-family: ui-monospace, Menlo, monospace;
      font-size: 12px;
      padding: 56px 16px 24px;
      overflow-y: auto;
      transform: translateX(-100%);
      transition: transform 0.2s ease;
    }
    .sdq-problem-drawer--open {
      transform: translateX(0);
    }
    .sdq-problem-drawer h2 {
      font-size: 13px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      margin-bottom: 8px;
      color: var(--sdq-accent);
    }
    .sdq-problem-drawer h3 {
      font-size: 14px;
      margin: 0 0 10px;
    }
    .sdq-problem-drawer p { line-height: 1.45; color: var(--sdq-text-muted); margin-bottom: 12px; }
    .sdq-problem-drawer ul { padding-left: 18px; color: var(--sdq-text-muted); }
    .sdq-problem-drawer li { margin-bottom: 6px; }
  `;
  document.head.append(style);
}

export function mountProblemDrawer(container: HTMLElement, problem: Problem): ProblemDrawer {
  injectStyles();

  const tab = document.createElement('button');
  tab.type = 'button';
  tab.className = 'sdq-problem-tab';
  tab.setAttribute('data-testid', 'problem-tab');

  const root = document.createElement('aside');
  root.className = 'sdq-problem-drawer';
  root.setAttribute('data-testid', 'problem-drawer');

  const render = (): void => {
    const copy = localizeProblem(problem, getLocale());
    tab.textContent = t('problem.tab');
    const heading = document.createElement('h2');
    heading.textContent = t('problem.heading');
    const title = document.createElement('h3');
    title.textContent = copy.title;
    const description = document.createElement('p');
    description.textContent = copy.description;
    const constraintsHeading = document.createElement('h2');
    constraintsHeading.textContent = t('problem.constraints');
    const list = document.createElement('ul');
    for (const constraint of copy.constraints) {
      const item = document.createElement('li');
      item.textContent = constraint;
      list.append(item);
    }
    root.replaceChildren(heading, title, description, constraintsHeading, list);
  };
  render();
  const onLocaleChange = (): void => {
    if (!root.isConnected) {
      window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
      return;
    }
    render();
  };
  window.addEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);

  let openState = false;
  const setOpen = (next: boolean): void => {
    openState = next;
    root.classList.toggle('sdq-problem-drawer--open', next);
  };

  tab.addEventListener('click', () => setOpen(!openState));

  container.append(tab, root);

  return {
    root,
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!openState),
    isOpen: () => openState,
    destroy: () => {
      window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
      tab.remove();
      root.remove();
    },
  };
}
