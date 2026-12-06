import './runes.css';
import type { ComponentType } from '../../../libs/shared/src/schema/component-types';
import { getLocale } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { glyphMarkup } from '../theme/runes';
import { isRuneId, runePath, runesIndexPath, type RuneLocale } from './ids';
import { renderIndex, renderSheet, runeName, type RuneSheets } from './render';
import { bindRuneSearch } from './search';

interface DrawerState {
  root: HTMLElement;
  title: HTMLElement;
  body: HTMLElement;
  index: HTMLButtonElement;
  page: HTMLAnchorElement;
  opener: HTMLElement | null;
  current: ComponentType | null;
  labels(): void;
}

let state: DrawerState | null = null;
const loaded = new Map<RuneLocale, RuneSheets>();

function locale(): RuneLocale {
  try {
    return getLocale();
  } catch {
    return 'pt-BR';
  }
}

async function sheetsFor(loc: RuneLocale): Promise<RuneSheets> {
  const hit = loaded.get(loc);
  if (hit) return hit;
  const sheets = loc === 'en' ? (await import('./sheets/en')).SHEETS_EN : (await import('./sheets/pt')).SHEETS_PT;
  loaded.set(loc, sheets);
  return sheets;
}

/** Esc closes the panel first, before the canvas or a modal under it reacts. */
function onKey(ev: KeyboardEvent): void {
  if (ev.key !== 'Escape' || !state || state.root.hidden) return;
  ev.stopImmediatePropagation();
  ev.preventDefault();
  close();
}

function close(): void {
  if (!state || state.root.hidden) return;
  document.removeEventListener('keydown', onKey, true);
  state.root.hidden = true;
  document.documentElement.dataset.runeDrawer = 'closed';
  const back = state.opener;
  state.opener = null;
  if (back?.isConnected) back.focus({ preventScroll: true });
}

function build(): DrawerState {
  const root = document.createElement('aside');
  root.className = 'rn-drawer';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'false');
  root.setAttribute('data-testid', 'rune-drawer');
  root.id = 'rn-drawer';
  const bar = document.createElement('div');
  bar.className = 'rn-drawer__bar';
  const title = document.createElement('p');
  title.className = 'rn-drawer__title';
  title.id = 'rn-drawer-title';
  root.setAttribute('aria-labelledby', title.id);
  const index = document.createElement('button');
  index.type = 'button';
  index.className = 'rn-drawer__btn';
  index.setAttribute('data-testid', 'rune-drawer-index');
  index.addEventListener('click', () => void render(null).then(() => body.focus({ preventScroll: true })));
  const page = document.createElement('a');
  page.className = 'rn-drawer__btn';
  page.target = '_blank';
  page.rel = 'noopener';
  page.setAttribute('data-testid', 'rune-drawer-page');
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'rn-drawer__btn';
  closeBtn.setAttribute('data-testid', 'rune-drawer-close');
  closeBtn.innerHTML = glyphMarkup('ui-close', '');
  closeBtn.addEventListener('click', close);
  bar.append(title, index, page, closeBtn);
  const body = document.createElement('div');
  body.className = 'rn-drawer__body';
  body.tabIndex = -1;
  body.addEventListener('click', (ev) => {
    if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    const a = (ev.target as Element | null)?.closest?.('a[data-rune]') as HTMLAnchorElement | null;
    const id = a?.dataset.rune;
    if (!a || !isRuneId(id)) return;
    ev.preventDefault();
    void render(id).then(() => body.focus({ preventScroll: true }));
  });
  root.append(bar, body);
  document.body.append(root);
  const labels = (): void => {
    closeBtn.setAttribute('aria-label', t('runes.close'));
    closeBtn.title = t('runes.close');
    index.textContent = t('runes.drawerIndex');
    page.textContent = t('runes.openPage');
  };
  labels();
  return { root, title, body, index, page, opener: null, current: null, labels };
}

async function render(id: ComponentType | null): Promise<void> {
  const s = state!;
  const loc = locale();
  s.labels();
  s.body.setAttribute('aria-busy', 'true');
  const sheets = await sheetsFor(loc);
  s.current = id;
  s.root.dataset.rune = id ?? 'index';
  s.index.hidden = id === null;
  if (id) {
    s.title.textContent = t('runes.drawer');
    s.page.href = runePath(id, loc);
    s.page.setAttribute('aria-label', tReplace('runes.openPageAria', { name: runeName(id) }));
    s.body.innerHTML = renderSheet(id, sheets[id], loc, { level: 2 });
  } else {
    s.title.textContent = t('runes.drawerIndex');
    s.page.href = runesIndexPath(loc);
    s.page.setAttribute('aria-label', tReplace('runes.openPageAria', { name: t('runes.drawerIndex') }));
    s.body.innerHTML = `<h2 class="rn-sheet__name">${t('runes.drawerIndex')}</h2>${renderIndex(sheets, loc, 2)}`;
    bindRuneSearch(s.body);
  }
  s.body.removeAttribute('aria-busy');
  s.body.scrollTop = 0;
}

/** Shows the sheet (or the index) in the side panel; the canvas behind keeps its drawing, selection and camera. */
export async function showRuneDrawer(id: ComponentType | null, opener: HTMLElement | null): Promise<void> {
  state ??= build();
  if (!state.root.isConnected) document.body.append(state.root);
  const wasOpen = !state.root.hidden;
  if (!wasOpen) state.opener = opener && !state.root.contains(opener) ? opener : null;
  state.root.hidden = false;
  document.addEventListener('keydown', onKey, true);
  document.documentElement.dataset.runeDrawer = 'open';
  await render(id);
  state.body.focus({ preventScroll: true });
}

export function closeRuneDrawer(): void {
  close();
}

export function runeDrawerState(): { open: boolean; rune: ComponentType | null } {
  return { open: !!state && !state.root.hidden, rune: state?.current ?? null };
}
