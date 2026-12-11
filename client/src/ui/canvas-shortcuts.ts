import { LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { t } from '../i18n/t';
import { chromeIcon } from '../theme/ui-glyphs';

export type CanvasMode = 'design' | 'disaster' | 'diagram';

export const MODE_KEYS: Record<string, CanvasMode> = { '1': 'design', '2': 'disaster', '3': 'diagram' };

export interface CanvasShortcutHandlers {
  /** Canvas phase on screen and no dialog over it. */
  isActive(): boolean;
  toggleMinimap(): void;
  toggleLock(): void;
  toggleLeft(): void;
  toggleRight(): void;
  toggleSimulation(): void;
  setMode(mode: CanvasMode): void;
  focusSearch(): void;
  openCommands(): void;
  zoomIn(): void;
  zoomOut(): void;
  openShortcuts(): void;
}

const NON_TEXT_INPUTS = new Set(['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color']);

/** Typing into a field: single-letter shortcuts never fire there (CANVAS-V2 §3). */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(target.type);
  return target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target.isContentEditable;
}

/**
 * Canvas v2 keyboard map: M minimap · L lock · Ctrl+B / ] panels · Shift+Enter simulate ·
 * 1/2/3 modes · / search · Ctrl+K commands · + / − zoom · ? shortcut list.
 * F (fit), Ctrl+Z / Ctrl+Shift+Z and Delete live where they already were.
 */
export function bindCanvasShortcuts(handlers: CanvasShortcutHandlers, target: Document = document): () => void {
  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.defaultPrevented || !handlers.isActive()) return;
    const mod = ev.ctrlKey || ev.metaKey;
    const key = ev.key;
    if (mod && !ev.altKey && key.toLowerCase() === 'k') {
      ev.preventDefault();
      handlers.openCommands();
      return;
    }
    if (isTypingTarget(ev.target)) return;
    if (mod && !ev.altKey && !ev.shiftKey && key.toLowerCase() === 'b') {
      ev.preventDefault();
      handlers.toggleLeft();
      return;
    }
    if (key === 'Enter' && ev.shiftKey && !mod && !ev.altKey) {
      ev.preventDefault();
      handlers.toggleSimulation();
      return;
    }
    if (mod || ev.altKey) return;
    if (key === '/') {
      ev.preventDefault();
      handlers.focusSearch();
      return;
    }
    if (key === '?') {
      ev.preventDefault();
      handlers.openShortcuts();
      return;
    }
    if (key === ']') {
      ev.preventDefault();
      handlers.toggleRight();
      return;
    }
    if (key === '+' || key === '=') {
      ev.preventDefault();
      handlers.zoomIn();
      return;
    }
    if (key === '-' || key === '−' || key === '_') {
      ev.preventDefault();
      handlers.zoomOut();
      return;
    }
    const mode = MODE_KEYS[key];
    if (mode) {
      ev.preventDefault();
      handlers.setMode(mode);
      return;
    }
    if (ev.shiftKey) return;
    if (key === 'm' || key === 'M') {
      ev.preventDefault();
      handlers.toggleMinimap();
      return;
    }
    if (key === 'l' || key === 'L') {
      ev.preventDefault();
      handlers.toggleLock();
    }
  };
  target.addEventListener('keydown', onKeyDown);
  return () => target.removeEventListener('keydown', onKeyDown);
}

const SHORTCUT_ROWS: ReadonlyArray<{ labelKey: string; keys: string | (() => string) }> = [
  { labelKey: 'shortcuts.zoom', keys: () => t('shortcuts.zoomKeys') },
  { labelKey: 'shortcuts.pan', keys: () => t('shortcuts.panKeys') },
  { labelKey: 'shortcuts.fit', keys: 'F' },
  { labelKey: 'shortcuts.lock', keys: 'L' },
  { labelKey: 'shortcuts.map', keys: 'M' },
  { labelKey: 'shortcuts.search', keys: '/' },
  { labelKey: 'shortcuts.commands', keys: 'Ctrl+K' },
  { labelKey: 'shortcuts.modes', keys: '1 · 2 · 3' },
  { labelKey: 'shortcuts.simulate', keys: 'Shift+Enter' },
  { labelKey: 'shortcuts.undo', keys: 'Ctrl+Z · Ctrl+Shift+Z' },
  { labelKey: 'shortcuts.delete', keys: 'Del' },
  { labelKey: 'notes.shortcut', keys: 'N' },
  { labelKey: 'shortcuts.panels', keys: 'Ctrl+B · ]' },
  { labelKey: 'shortcuts.help', keys: '?' },
  { labelKey: 'shortcuts.waveSpeed', keys: 'V' },
  { labelKey: 'shortcuts.wavePause', keys: 'P' },
];

export interface ShortcutsDialog {
  root: HTMLElement;
  open(): void;
  close(): void;
  isOpen(): boolean;
  destroy(): void;
}

export function injectDialogStyles(): void {
  if (document.getElementById('sdq-cv-dialog-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-cv-dialog-styles';
  style.textContent = `
    .sdq-cv-dialog-scrim { position: fixed; inset: 0; z-index: 60; background: color-mix(in srgb, var(--g-abyss) 60%, transparent); display: grid; place-items: start center; padding-top: 12vh; }
    .sdq-cv-dialog-scrim[hidden] { display: none; }
    .sdq-cv-dialog {
      width: min(560px, calc(100vw - 32px));
      max-height: calc(100dvh - 24vh);
      display: flex;
      flex-direction: column;
      background: var(--g-crypt);
      border: 1px solid var(--g-line-rune);
      border-radius: var(--g-r-panel);
      box-shadow: var(--g-float);
      color: var(--g-bone);
      font-family: var(--g-font-body);
    }
    .sdq-cv-dialog__head { display: flex; align-items: center; gap: 8px; padding: 10px 10px 10px 16px; border-bottom: 1px solid var(--g-line-iron); }
    .sdq-cv-dialog__head h2 { flex: 1; margin: 0; font: 700 17px var(--g-font-body); }
    .sdq-cv-dialog__close { width: 36px; height: 36px; display: inline-grid; place-items: center; background: none; border: 1px solid transparent; border-radius: var(--g-r-ctl); color: var(--g-ash); cursor: pointer; }
    .sdq-cv-dialog__close:hover { color: var(--g-bone); background: var(--g-stone); border-color: var(--g-line-iron); }
    .sdq-cv-dialog__close svg { width: 18px; height: 18px; }
    .sdq-cv-dialog__body { overflow: auto; padding: 8px 16px 16px; }
    .sdq-cv-shortcuts { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 16px; margin: 0; }
    .sdq-cv-shortcuts dt, .sdq-cv-shortcuts dd { margin: 0; padding: 9px 0; border-bottom: 1px solid var(--g-line-iron); font-size: 15px; }
    .sdq-cv-shortcuts dd { font: 600 13px var(--g-font-mono); color: var(--g-ash); text-align: right; white-space: nowrap; }
  `;
  document.head.append(style);
}

export function mountShortcutsDialog(host: HTMLElement): ShortcutsDialog {
  injectDialogStyles();
  const scrim = document.createElement('div');
  scrim.className = 'sdq-cv-dialog-scrim';
  scrim.hidden = true;
  const dialog = document.createElement('div');
  dialog.className = 'sdq-cv-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('data-testid', 'canvas-shortcuts');
  const head = document.createElement('div');
  head.className = 'sdq-cv-dialog__head';
  const h2 = document.createElement('h2');
  h2.id = 'sdq-cv-shortcuts-title';
  dialog.setAttribute('aria-labelledby', h2.id);
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'sdq-cv-dialog__close';
  closeBtn.append(chromeIcon('close'));
  head.append(h2, closeBtn);
  const body = document.createElement('div');
  body.className = 'sdq-cv-dialog__body';
  const list = document.createElement('dl');
  list.className = 'sdq-cv-shortcuts';
  body.append(list);
  dialog.append(head, body);
  scrim.append(dialog);
  host.append(scrim);

  let returnFocus: HTMLElement | null = null;
  const render = (): void => {
    h2.textContent = t('shortcuts.title');
    closeBtn.setAttribute('aria-label', t('shortcuts.close'));
    list.replaceChildren(
      ...SHORTCUT_ROWS.flatMap((row) => {
        const dt = document.createElement('dt');
        dt.textContent = t(row.labelKey);
        const dd = document.createElement('dd');
        dd.textContent = typeof row.keys === 'function' ? row.keys() : row.keys;
        return [dt, dd];
      }),
    );
  };
  render();
  const close = (): void => {
    if (scrim.hidden) return;
    scrim.hidden = true;
    returnFocus?.focus();
  };
  const open = (): void => {
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    render();
    scrim.hidden = false;
    closeBtn.focus();
  };
  closeBtn.addEventListener('click', close);
  scrim.addEventListener('click', (ev) => {
    if (ev.target === scrim) close();
  });
  dialog.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      close();
    }
  });
  window.addEventListener(LOCALE_CHANGE_EVENT, render);
  return {
    root: scrim,
    open,
    close,
    isOpen: () => !scrim.hidden,
    destroy() {
      window.removeEventListener(LOCALE_CHANGE_EVENT, render);
      scrim.remove();
    },
  };
}
