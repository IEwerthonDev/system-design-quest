const STYLE_ID = 'sdq-app-notice-styles';

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) {
    return;
  }
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .sdq-app-notice {
      position: fixed;
      top: calc(16px + env(safe-area-inset-top, 0px));
      left: 50%;
      transform: translateX(-50%);
      z-index: 60;
      display: flex;
      gap: 12px;
      align-items: flex-start;
      max-width: min(480px, calc(100vw - 24px));
      padding: 12px 16px;
      border-radius: var(--sdq-radius-sm, 6px);
      background: var(--sdq-bg-elevated, #16121e);
      border: 1px solid var(--sdq-border, rgba(255,255,255,0.12));
      color: var(--sdq-text, #f4f4f5);
      font: 500 13px var(--sdq-font, system-ui, sans-serif);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
    }
    .sdq-app-notice__body { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .sdq-app-notice__close {
      background: none; border: 0; color: inherit; cursor: pointer;
      font-size: 16px; line-height: 1; min-width: 32px; min-height: 32px;
    }
  `;
  document.head.append(style);
}

export interface AppNoticeOptions {
  testId?: string;
  closeLabel?: string;
  timeoutMs?: number;
  body?: HTMLElement;
}

export function showAppNotice(
  host: HTMLElement,
  message: string,
  options: AppNoticeOptions = {},
): HTMLElement {
  ensureStyles();
  const notice = document.createElement('div');
  notice.className = 'sdq-app-notice';
  notice.setAttribute('role', 'status');
  notice.setAttribute('data-testid', options.testId ?? 'app-notice');
  const body = document.createElement('div');
  body.className = 'sdq-app-notice__body';
  body.textContent = message;
  if (options.body) {
    body.append(options.body);
  }
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'sdq-app-notice__close';
  close.textContent = '×';
  close.setAttribute('aria-label', options.closeLabel ?? 'Close');
  close.addEventListener('click', () => notice.remove());
  notice.append(body, close);
  host.append(notice);
  if (options.timeoutMs && options.timeoutMs > 0) {
    window.setTimeout(() => notice.remove(), options.timeoutMs);
  }
  return notice;
}
