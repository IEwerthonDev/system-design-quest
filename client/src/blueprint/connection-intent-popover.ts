import {
  CONNECTION_INTENTS,
  resolveMenuSelection,
  type ConnectionIntentId,
} from './connection-intents';
import { t } from '../i18n/t';

export interface ConnectionIntentPopoverCallbacks {
  onSelect(edgeId: string, intentId: ConnectionIntentId): void;
  onClose(): void;
  onDelete?(edgeId: string): void;
  /** Edge intent `celebrity` (M2 hybrid feed): read path for huge accounts, outside the fan-out. */
  isCelebrity?(edgeId: string): boolean;
  onCelebrity?(edgeId: string, on: boolean): void;
}

export interface ConnectionIntentAnchor {
  x: number;
  y: number;
}

export interface ConnectionIntentPopover {
  root: HTMLElement;
  open(edgeId: string, label: string | undefined, anchor?: ConnectionIntentAnchor): void;
  close(): void;
  destroy(): void;
}

const SHEET_BREAKPOINT = 640;

function injectStyles(): void {
  if (document.getElementById('sdq-connection-intent-styles')) {
    return;
  }
  const style = document.createElement('style');
  style.id = 'sdq-connection-intent-styles';
  style.textContent = `
    .sdq-connection-intent {
      position: fixed;
      z-index: 45;
      width: 300px;
      max-height: min(70vh, 100%);
      overflow-y: auto;
      background: var(--sdq-bg-elevated);
      border: 1px solid color-mix(in srgb, var(--g-ash) 35%, transparent);
      border-radius: var(--sdq-radius);
      color: var(--sdq-text);
      font: 400 14px/1.4 var(--g-font-body, system-ui, sans-serif);
      padding: 12px 14px 14px;
      box-shadow: 0 12px 40px rgba(0,0,0,0.45);
      box-sizing: border-box;
    }
    .sdq-connection-intent[hidden] { display: none !important; }
    .sdq-connection-intent--sheet {
      left: 0 !important;
      right: 0 !important;
      bottom: 0 !important;
      top: auto !important;
      width: 100% !important;
      max-width: 100%;
      border-radius: var(--sdq-radius-lg) 12px 0 0;
      max-height: min(70vh, calc(100% - 8px));
    }
    .sdq-connection-intent__header {
      display: flex; align-items: center; gap: 8px; margin-bottom: 10px;
    }
    .sdq-connection-intent__titles { flex: 1; min-width: 0; }
    .sdq-connection-intent__title {
      font-weight: 700; display: block;
    }
    .sdq-connection-intent__role {
      color: var(--sdq-text-muted); font-size: 13px; margin-top: 2px;
    }
    .sdq-connection-intent__close {
      background: transparent; border: none; color: var(--sdq-text-muted); cursor: pointer; font-size: 18px;
      min-width: 44px; min-height: 44px;
    }
    .sdq-connection-intent__option {
      display: block; width: 100%; text-align: left;
      background: color-mix(in srgb, var(--g-abyss) 25%, transparent); border: 1px solid color-mix(in srgb, var(--g-ash) 25%, transparent);
      color: inherit; font: inherit; border-radius: var(--sdq-radius-sm); padding: 10px 12px;
      margin-bottom: 8px; cursor: pointer;
    }
    .sdq-connection-intent__option:last-child { margin-bottom: 0; }
    .sdq-connection-intent__option.is-selected,
    .sdq-connection-intent__option[aria-selected="true"] {
      border-color: var(--sdq-accent); background: var(--sdq-accent-muted);
    }
    .sdq-connection-intent__option-codes {
      display: flex; gap: 8px; align-items: baseline; margin-bottom: 4px;
    }
    .sdq-connection-intent__short { font: 700 13px var(--g-font-mono, ui-monospace, monospace); color: var(--sdq-text); }
    .sdq-connection-intent__option-role { color: var(--sdq-text-muted); font-size: 13px; }
    .sdq-connection-intent__option-desc { color: var(--sdq-text-muted); line-height: 1.35; font-size: 13px; }
    .sdq-connection-intent__switch {
      display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px; width: 100%; min-height: 44px; margin: 0 0 8px;
      padding: 8px 10px; text-align: left; cursor: pointer; background: transparent; color: inherit; font: inherit;
      border: 1px solid var(--sdq-border); border-radius: var(--sdq-radius-sm);
    }
    .sdq-connection-intent__switch .sdq-connection-intent__option-desc { grid-column: 1 / -1; }
    .sdq-connection-intent__switch-state { font-weight: 700; color: var(--sdq-text-muted); }
    .sdq-connection-intent__switch[aria-checked="true"] { border-color: var(--g-ok); }
    .sdq-connection-intent__switch[aria-checked="true"] .sdq-connection-intent__switch-state { color: var(--g-ok); }
    .sdq-connection-intent__delete {
      display: block; width: 100%; margin-top: 10px; min-height: 44px;
      background: transparent; border: 1px solid var(--sdq-danger);
      color: var(--sdq-danger); font: inherit; border-radius: var(--sdq-radius-sm);
      padding: 10px 12px; cursor: pointer; font-weight: 700;
    }
  `;
  document.head.append(style);
}

function roleHeaderLabel(
  selection: ReturnType<typeof resolveMenuSelection>,
): string {
  if (selection === null) return t('edge.intent.role.req');
  if (selection === 'custom') return t('edge.intent.role.custom');
  const opt = CONNECTION_INTENTS.find((o) => o.id === selection);
  return t(opt?.roleKey ?? 'edge.intent.role.custom');
}

export function mountConnectionIntentPopover(
  host: HTMLElement,
  callbacks: ConnectionIntentPopoverCallbacks,
): ConnectionIntentPopover {
  injectStyles();
  const root = document.createElement('div');
  root.className = 'sdq-connection-intent';
  root.setAttribute('data-testid', 'connection-intent');
  root.hidden = true;
  host.append(root);

  let currentEdgeId: string | null = null;

  const render = (edgeId: string, label: string | undefined): void => {
    currentEdgeId = edgeId;
    const selection = resolveMenuSelection(label, edgeId);
    root.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'sdq-connection-intent__header';
    const titles = document.createElement('div');
    titles.className = 'sdq-connection-intent__titles';
    const title = document.createElement('span');
    title.className = 'sdq-connection-intent__title';
    title.setAttribute('data-testid', 'connection-intent-title');
    title.textContent = t('edge.intent.title');
    const role = document.createElement('div');
    role.className = 'sdq-connection-intent__role';
    role.setAttribute('data-testid', 'connection-intent-role');
    role.textContent = roleHeaderLabel(selection);
    titles.append(title, role);

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'sdq-connection-intent__close';
    close.setAttribute('aria-label', t('notice.close'));
    close.textContent = '×';
    close.addEventListener('click', () => callbacks.onClose());
    header.append(titles, close);
    root.append(header);

    for (const intent of CONNECTION_INTENTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sdq-connection-intent__option';
      btn.setAttribute('data-testid', 'connection-intent-option');
      btn.setAttribute('data-intent-id', intent.id);
      const isActive = selection === intent.id;
      if (isActive) {
        btn.classList.add('is-selected');
        btn.setAttribute('aria-selected', 'true');
      } else {
        btn.setAttribute('aria-selected', 'false');
      }

      const codes = document.createElement('div');
      codes.className = 'sdq-connection-intent__option-codes';
      const short = document.createElement('span');
      short.className = 'sdq-connection-intent__short';
      short.textContent = intent.shortLabel;
      const optRole = document.createElement('span');
      optRole.className = 'sdq-connection-intent__option-role';
      optRole.textContent = t(intent.roleKey);
      codes.append(short, optRole);

      const desc = document.createElement('div');
      desc.className = 'sdq-connection-intent__option-desc';
      desc.textContent = t(intent.descriptionKey);

      btn.append(codes, desc);
      btn.addEventListener('click', () => {
        if (!currentEdgeId) return;
        callbacks.onSelect(currentEdgeId, intent.id);
      });
      root.append(btn);
    }

    if (callbacks.onCelebrity) {
      const on = callbacks.isCelebrity?.(edgeId) ?? false;
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'sdq-connection-intent__switch';
      sw.setAttribute('role', 'switch');
      sw.setAttribute('aria-checked', String(on));
      sw.setAttribute('data-testid', 'connection-intent-celebrity');
      const name = document.createElement('span');
      name.className = 'sdq-connection-intent__short';
      name.textContent = t('edge.celebrity');
      const state = document.createElement('span');
      state.className = 'sdq-connection-intent__switch-state';
      state.textContent = on ? t('inspector.on') : t('inspector.off');
      const note = document.createElement('span');
      note.className = 'sdq-connection-intent__option-desc';
      note.textContent = t('edge.celebrityNote');
      sw.append(name, state, note);
      sw.addEventListener('click', () => {
        if (!currentEdgeId) return;
        callbacks.onCelebrity?.(currentEdgeId, !on);
      });
      root.append(sw);
    }

    if (callbacks.onDelete) {
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'sdq-connection-intent__delete';
      del.setAttribute('data-testid', 'connection-intent-delete');
      del.textContent = t('edge.intent.delete');
      del.addEventListener('click', () => {
        if (!currentEdgeId || !callbacks.onDelete) return;
        callbacks.onDelete(currentEdgeId);
      });
      root.append(del);
    }
  };

  const position = (anchor?: ConnectionIntentAnchor): void => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    root.classList.remove('sdq-connection-intent--sheet');
    root.style.left = '';
    root.style.right = '';
    root.style.bottom = '';
    root.style.top = '';
    root.style.width = '';

    if (vw <= SHEET_BREAKPOINT) {
      root.classList.add('sdq-connection-intent--sheet');
      root.style.left = '0px';
      root.style.right = '0px';
      root.style.bottom = '0px';
      root.style.width = `${vw}px`;
      root.style.maxHeight = `${Math.min(Math.floor(vh * 0.7), vh - 8)}px`;
      return;
    }

    const width = 300;
    const estimatedHeight = 360;
    let left = anchor?.x ?? 24;
    let top = anchor?.y ?? 24;
    left = Math.max(8, Math.min(left, vw - width - 8));
    top = Math.max(8, Math.min(top, vh - estimatedHeight - 8));
    root.style.left = `${left}px`;
    root.style.top = `${top}px`;
    root.style.width = `${width}px`;
  };

  return {
    root,
    open(edgeId, label, anchor) {
      render(edgeId, label);
      root.hidden = false;
      position(anchor);
    },
    close() {
      root.hidden = true;
      currentEdgeId = null;
    },
    destroy() {
      root.remove();
    },
  };
}
