import { MQ } from './breakpoints';

export interface SessionHeader {
  root: HTMLElement;
  setTitle(title: string): void;
  setVisible(visible: boolean): void;
  /** Far left — phase back button during canvas. */
  leadingSlot: HTMLElement;
  /** Next to the title — Problema, Desfazer/Refazer. */
  toolsSlot: HTMLElement;
  /** Right side status (cost/month, interview clock): read at a glance, never clicked. */
  statusSlot: HTMLElement;
  /** Right edge actions — ⋯ menu and Submeter (fixed corner). */
  trailingSlot: HTMLElement;
  /** Kept for callers that still mount controls in the header (unused by the canvas). */
  controlsSlot: HTMLElement;
  /** Interview clock slot, inside the status area so it never covers a control. */
  timerSlot: HTMLElement;
  destroy(): void;
}

export const SESSION_HEADER_HEIGHT = 56;

function injectStyles(): void {
  if (document.getElementById('sdq-session-header-styles')) {
    return;
  }
  const style = document.createElement('style');
  style.id = 'sdq-session-header-styles';
  style.textContent = `
    .sdq-session-header {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      height: 56px;
      z-index: 18;
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto auto;
      align-items: center;
      gap: 12px;
      padding: 0 12px;
      padding-top: env(safe-area-inset-top, 0px);
      box-sizing: content-box;
      background: var(--g-crypt);
      border-bottom: 1px solid var(--g-line-iron);
      font-family: var(--g-font-body);
    }
    .sdq-session-header__leading,
    .sdq-session-header__main,
    .sdq-session-header__tools,
    .sdq-session-header__status,
    .sdq-session-header__trailing {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .sdq-session-header__leading:empty,
    .sdq-session-header__tools:empty,
    .sdq-session-header__controls:empty,
    .sdq-session-header__timer:empty { display: none; }
    .sdq-session-header__title {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font: 700 17px/1.2 var(--g-font-body);
      color: var(--g-bone);
    }
    .sdq-session-header__tools { flex: none; }
    .sdq-session-header__status {
      gap: 12px;
      color: var(--g-ash);
      font: 500 13px/1.2 var(--g-font-body);
    }
    .sdq-session-header__trailing { justify-content: flex-end; }
    .sdq-session-header__controls { display: none; }
    @media ${MQ.touch} {
      .sdq-session-header {
        height: 52px;
        gap: 6px;
        padding-left: 6px;
        padding-right: 6px;
        grid-template-columns: auto minmax(0, 1fr) auto auto;
      }
      .sdq-session-header__title { font-size: 15px; }
      .sdq-session-header__tools { display: none; }
    }
    .sdq-session-header[hidden] { display: none !important; }
  `;
  document.head.append(style);
}

export function mountSessionHeader(container: HTMLElement, problemTitle: string): SessionHeader {
  injectStyles();
  const root = document.createElement('header');
  root.className = 'sdq-session-header';
  root.setAttribute('data-testid', 'session-header');
  root.hidden = true;

  const leadingSlot = document.createElement('div');
  leadingSlot.className = 'sdq-session-header__leading';
  leadingSlot.setAttribute('data-testid', 'session-header-leading');

  const main = document.createElement('div');
  main.className = 'sdq-session-header__main';
  const titleEl = document.createElement('strong');
  titleEl.className = 'sdq-session-header__title';
  titleEl.setAttribute('data-testid', 'session-title');
  titleEl.textContent = problemTitle;
  titleEl.title = problemTitle;
  const toolsSlot = document.createElement('div');
  toolsSlot.className = 'sdq-session-header__tools';
  toolsSlot.setAttribute('data-testid', 'session-header-tools');
  main.append(titleEl, toolsSlot);

  const statusSlot = document.createElement('div');
  statusSlot.className = 'sdq-session-header__status';
  statusSlot.setAttribute('data-testid', 'session-header-status');
  const timerSlot = document.createElement('div');
  timerSlot.className = 'sdq-session-header__timer';
  timerSlot.setAttribute('data-testid', 'session-header-timer');
  statusSlot.append(timerSlot);

  const trailingSlot = document.createElement('div');
  trailingSlot.className = 'sdq-session-header__trailing';
  trailingSlot.setAttribute('data-testid', 'session-header-trailing');

  const controlsSlot = document.createElement('div');
  controlsSlot.className = 'sdq-session-header__controls';

  root.append(leadingSlot, main, statusSlot, trailingSlot, controlsSlot);
  container.append(root);

  return {
    root,
    leadingSlot,
    toolsSlot,
    statusSlot,
    trailingSlot,
    controlsSlot,
    timerSlot,
    setTitle(title) {
      titleEl.textContent = title;
      titleEl.title = title;
    },
    setVisible(visible) {
      root.hidden = !visible;
    },
    destroy: () => root.remove(),
  };
}
