import { LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { chromeIcon } from '../theme/ui-glyphs';
import { normalizeSearch } from './component-search';
import { injectDialogStyles } from './canvas-shortcuts';

export type CommandGroup = 'add' | 'mode' | 'action';

export interface CanvasCommand {
  id: string;
  group: CommandGroup;
  label: string;
  /** Shortcut shown on the right ("Shift+Enter"). */
  keys?: string;
  /** Extra words that should find it (uses, synonyms). */
  keywords?: string;
  disabled?: boolean;
  run(): void;
}

export interface CommandPalette {
  root: HTMLElement;
  open(): void;
  close(): void;
  isOpen(): boolean;
  /** Commands currently listed, in order (for tests and screen readers). */
  visible(): CanvasCommand[];
  destroy(): void;
}

const GROUP_ORDER: CommandGroup[] = ['action', 'mode', 'add'];

export function filterCommands(commands: readonly CanvasCommand[], query: string): CanvasCommand[] {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  const enabled = commands.filter((c) => !c.disabled);
  if (words.length === 0) return [...enabled].sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
  const scored = enabled
    .map((c, i) => {
      const label = normalizeSearch(c.label);
      const hay = `${label} ${normalizeSearch(c.keywords ?? '')}`;
      if (!words.every((w) => hay.includes(w))) return null;
      const score = words.reduce((acc, w) => acc + (label.includes(w) ? 2 : 1), 0);
      return { c, i, score };
    })
    .filter((x): x is { c: CanvasCommand; i: number; score: number } => x !== null);
  return scored.sort((a, b) => b.score - a.score || a.i - b.i).map((x) => x.c);
}

function injectStyles(): void {
  if (document.getElementById('sdq-cmd-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-cmd-styles';
  style.textContent = `
    .sdq-cmd__search { display: flex; align-items: center; gap: 10px; padding: 0 14px; height: 52px; border-bottom: 1px solid var(--g-line-iron); color: var(--g-dust); }
    .sdq-cmd__search svg { width: 18px; height: 18px; flex: none; }
    .sdq-cmd__search input { flex: 1; min-width: 0; height: 100%; background: none; border: 0; outline: none; color: var(--g-bone); font: 500 16px var(--g-font-body); }
    .sdq-cmd__list { list-style: none; margin: 0; padding: 6px; overflow: auto; }
    .sdq-cmd__group { padding: 10px 10px 4px; font: 600 12px var(--g-font-body); color: var(--g-dust); }
    .sdq-cmd__item { display: flex; align-items: center; gap: 12px; min-height: 40px; padding: 0 10px; border-radius: var(--g-r-ctl); color: var(--g-bone); font: 500 15px var(--g-font-body); cursor: pointer; }
    .sdq-cmd__item[aria-selected="true"] { background: var(--g-arcane-night); box-shadow: inset 0 0 0 1px var(--g-arcane); }
    .sdq-cmd__item span:first-child { flex: 1; min-width: 0; }
    .sdq-cmd__keys { font: 600 12px var(--g-font-mono); color: var(--g-ash); white-space: nowrap; }
    .sdq-cmd__empty { padding: 16px 12px; color: var(--g-ash); font: 500 15px var(--g-font-body); }
  `;
  document.head.append(style);
}

/** Ctrl+K / ⌘K: one field to add a component, switch mode or run an action (CANVAS-V2 §3). */
export function mountCommandPalette(host: HTMLElement, getCommands: () => CanvasCommand[]): CommandPalette {
  injectDialogStyles();
  injectStyles();
  const scrim = document.createElement('div');
  scrim.className = 'sdq-cv-dialog-scrim';
  scrim.hidden = true;
  const dialog = document.createElement('div');
  dialog.className = 'sdq-cv-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('data-testid', 'command-palette');
  const search = document.createElement('div');
  search.className = 'sdq-cmd__search';
  const input = document.createElement('input');
  input.type = 'text';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-expanded', 'true');
  input.setAttribute('data-testid', 'command-input');
  const list = document.createElement('ul');
  list.className = 'sdq-cmd__list';
  list.id = 'sdq-cmd-list';
  list.setAttribute('role', 'listbox');
  input.setAttribute('aria-controls', list.id);
  search.append(chromeIcon('command'), input);
  dialog.append(search, list);
  scrim.append(dialog);
  host.append(scrim);

  let shown: CanvasCommand[] = [];
  let active = 0;
  let returnFocus: HTMLElement | null = null;

  const label = (): void => {
    dialog.setAttribute('aria-label', t('cmd.title'));
    input.placeholder = t('cmd.placeholder');
    input.setAttribute('aria-label', t('cmd.placeholder'));
  };
  const render = (): void => {
    shown = filterCommands(getCommands(), input.value);
    active = Math.min(active, Math.max(0, shown.length - 1));
    const rows: HTMLElement[] = [];
    let lastGroup: CommandGroup | null = null;
    shown.forEach((cmd, i) => {
      if (!input.value.trim() && cmd.group !== lastGroup) {
        const g = document.createElement('li');
        g.className = 'sdq-cmd__group';
        g.setAttribute('role', 'presentation');
        g.textContent = t(`cmd.group.${cmd.group}`);
        rows.push(g);
        lastGroup = cmd.group;
      }
      const li = document.createElement('li');
      li.className = 'sdq-cmd__item';
      li.id = `sdq-cmd-${i}`;
      li.setAttribute('role', 'option');
      li.dataset.command = cmd.id;
      li.setAttribute('aria-selected', String(i === active));
      const name = document.createElement('span');
      name.textContent = cmd.label;
      li.append(name);
      if (cmd.keys) {
        const keys = document.createElement('span');
        keys.className = 'sdq-cmd__keys';
        keys.textContent = cmd.keys;
        li.append(keys);
      }
      li.addEventListener('mousemove', () => {
        if (active !== i) {
          active = i;
          syncActive();
        }
      });
      li.addEventListener('click', () => runAt(i));
      rows.push(li);
    });
    if (shown.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'sdq-cmd__empty';
      empty.setAttribute('role', 'presentation');
      empty.textContent = tReplace('cmd.empty', { q: input.value.trim() });
      rows.push(empty);
    }
    list.replaceChildren(...rows);
    syncActive();
  };
  const syncActive = (): void => {
    for (const el of list.querySelectorAll<HTMLElement>('[role="option"]')) {
      const on = el.id === `sdq-cmd-${active}`;
      el.setAttribute('aria-selected', String(on));
      if (on) {
        input.setAttribute('aria-activedescendant', el.id);
        el.scrollIntoView?.({ block: 'nearest' });
      }
    }
  };
  const close = (restore = true): void => {
    if (scrim.hidden) return;
    scrim.hidden = true;
    if (restore) returnFocus?.focus();
  };
  const runAt = (i: number): void => {
    const cmd = shown[i];
    if (!cmd) return;
    close(false);
    cmd.run();
  };
  const open = (): void => {
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    label();
    input.value = '';
    active = 0;
    scrim.hidden = false;
    render();
    input.focus();
  };

  input.addEventListener('input', () => {
    active = 0;
    render();
  });
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (shown.length === 0) return;
      active = (active + (ev.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length;
      syncActive();
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      runAt(active);
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      close();
    }
  });
  scrim.addEventListener('click', (ev) => {
    if (ev.target === scrim) close();
  });
  window.addEventListener(LOCALE_CHANGE_EVENT, label);

  return {
    root: scrim,
    open,
    close: () => close(),
    isOpen: () => !scrim.hidden,
    visible: () => [...shown],
    destroy() {
      window.removeEventListener(LOCALE_CHANGE_EVENT, label);
      scrim.remove();
    },
  };
}
