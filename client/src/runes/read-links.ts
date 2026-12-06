import type { ComponentType } from '../../../libs/shared/src/schema/component-types';
import { getComponentMeta } from '../../../libs/shared/src/catalog/component-catalog';
import { t, tReplace } from '../i18n/t';
import { runePath } from './ids';
import { getLocale } from '../i18n/locale';
import { openRune } from './open';

function injectStyles(): void {
  if (document.getElementById('rn-read-styles')) return;
  const style = document.createElement('style');
  style.id = 'rn-read-styles';
  style.textContent = `
    .rn-read { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 10px; margin-top: 6px; font: 400 14px var(--g-font-body); color: var(--g-dust); }
    .rn-read__link { display: inline-flex; align-items: center; min-height: 32px; color: var(--g-arcane); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
    .rn-read__link:hover { color: var(--g-arcane-hi); }
    .rn-read__link:focus-visible { outline: none; box-shadow: var(--g-focus); border-radius: var(--g-r-ctl); }
    @media (pointer: coarse) { .rn-read__link { min-height: var(--g-touch); } }
  `;
  document.head.append(style);
}

function safeLocale(): 'pt-BR' | 'en' {
  try {
    return getLocale();
  } catch {
    return 'pt-BR';
  }
}

/**
 * One link to a rune sheet. A real link (`/runas/<id>`, so a middle click opens the page) that, on a plain
 * click, opens the drawer over the canvas instead. Clicks and keys stop here so a card around it is not picked.
 */
export function runeLink(id: ComponentType, label?: string): HTMLAnchorElement {
  injectStyles();
  const a = document.createElement('a');
  a.className = 'rn-read__link';
  a.href = runePath(id, safeLocale());
  a.dataset.rune = id;
  a.setAttribute('data-testid', `rune-link-${id}`);
  a.textContent = label ?? getComponentMeta(id).label;
  a.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    ev.preventDefault();
    void openRune(id, a);
  });
  a.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.stopPropagation();
      if (ev.key === ' ') {
        ev.preventDefault();
        void openRune(id, a);
      }
    }
  });
  return a;
}

/** "Leia: Cache · Banco SQL" under a finding, a card or a judge item. Empty list gives null. */
export function readLinks(ids: readonly ComponentType[], testId?: string): HTMLElement | null {
  if (ids.length === 0) return null;
  injectStyles();
  const wrap = document.createElement('span');
  wrap.className = 'rn-read';
  if (testId) wrap.setAttribute('data-testid', testId);
  if (ids.length === 1) {
    wrap.append(runeLink(ids[0]!, tReplace('runes.readAbout', { name: getComponentMeta(ids[0]!).label })));
    return wrap;
  }
  const label = document.createElement('span');
  label.textContent = t('runes.read');
  wrap.append(label, ...ids.map((id) => runeLink(id)));
  return wrap;
}
