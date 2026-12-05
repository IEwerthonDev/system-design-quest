import {
  getComponentsByCategory,
  type CatalogTier,
  type ComponentCategory,
  type ComponentType,
} from '@sdq/shared';
import { LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { CATEGORY_RARITY, categoryColor } from '../theme/tokens';
import { runeIcon, schoolIcon, uiIcon } from '../theme/runes';
import { bindComponentTooltip } from './glossary';
import {
  applyPaletteCollapsed,
  isCoarsePointer,
  PHONE_MAX_WIDTH,
} from './responsive';

export const PALETTE_DROP_EVENT = 'palette:drop';
export const PALETTE_MIME_TYPE = 'application/x-sdq-component';

export const PALETTE_CATEGORY_ORDER: readonly ComponentCategory[] = [
  'client',
  'edge',
  'traffic',
  'compute',
  'data',
  'messaging',
  'observability',
  'security',
];

export const PALETTE_CATEGORY_LABELS: Record<ComponentCategory, string> = {
  client: 'Client',
  edge: 'Edge',
  traffic: 'Traffic',
  compute: 'Compute',
  data: 'Data',
  messaging: 'Messaging',
  observability: 'Observability',
  security: 'Security',
};


export interface PaletteDropDetail {
  type: ComponentType;
  clientX: number;
  clientY: number;
  /** Tap/click place (mobile) vs HTML5 drag drop */
  source?: 'drag' | 'tap';
}

export interface MountPaletteOptions {
  tier?: CatalogTier;
  dropTarget?: HTMLElement;
  /** Called after a tap-to-add so chrome can collapse the phone drawer. */
  onTapPlace?: (type: ComponentType) => void;
}

export interface PaletteHandle {
  root: HTMLElement;
  fab: HTMLButtonElement;
  backdrop: HTMLElement;
  open(): void;
  close(): void;
  toggle(): void;
  isOpen(): boolean;
  setVisible(visible: boolean): void;
  destroy(): void;
}

export function resolvePaletteDropTarget(explicit?: HTMLElement): HTMLElement | null {
  if (explicit) {
    return explicit;
  }
  return document.querySelector<HTMLElement>('[data-testid="blueprint-canvas"]');
}

export function dispatchPalettePlace(
  dropTarget: HTMLElement,
  type: ComponentType,
  clientX: number,
  clientY: number,
  source: 'drag' | 'tap' = 'tap',
): void {
  dropTarget.dispatchEvent(
    new CustomEvent<PaletteDropDetail>(PALETTE_DROP_EVENT, {
      detail: { type, clientX, clientY, source },
      bubbles: true,
    }),
  );
}

/** Center of the part of the canvas the player can see, excluding an open palette over its left edge. */
export function visibleCenterOf(
  target: HTMLElement,
  palette?: HTMLElement | null,
): { clientX: number; clientY: number } {
  const rect = target.getBoundingClientRect();
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : rect.right;
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : rect.bottom;
  let left = Math.max(rect.left, 0);
  const right = Math.min(rect.right, viewportWidth || rect.right);
  const top = Math.max(rect.top, 0);
  const bottom = Math.min(rect.bottom, viewportHeight || rect.bottom);
  if (palette && !palette.hidden && !palette.classList.contains('sdq-palette--collapsed')) {
    const paletteRect = palette.getBoundingClientRect();
    if (paletteRect.right > left && paletteRect.right < right) {
      left = paletteRect.right;
    }
  }
  return { clientX: left + (right - left) / 2, clientY: top + (bottom - top) / 2 };
}

function centerOf(el: HTMLElement): { clientX: number; clientY: number } {
  const rect = el.getBoundingClientRect();
  return {
    clientX: rect.left + rect.width / 2,
    clientY: rect.top + rect.height / 2,
  };
}

function injectPaletteStyles(root: HTMLElement): void {
  if (document.getElementById('sdq-palette-styles')) {
    return;
  }

  const style = document.createElement('style');
  style.id = 'sdq-palette-styles';
  style.textContent = `
    .sdq-palette {
      position: fixed;
      top: 0;
      left: 0;
      width: 220px;
      height: 100%;
      overflow-y: auto;
      overscroll-behavior: contain;
      background: var(--sdq-bg-elevated);
      border-right: 1px solid var(--sdq-border, rgba(255,255,255,0.08));
      color: var(--sdq-text);
      font-family: var(--sdq-font, system-ui, sans-serif);
      font-size: 13px;
      z-index: 10;
      padding: 12px 10px 24px calc(10px + var(--sdq-problem-tab-width, 32px));
      transition: width 0.18s ease;
    }
    .sdq-palette__header {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 12px;
    }
    .sdq-palette__title {
      font: 700 17px/1.2 var(--g-font-body);
      color: var(--g-bone);
      letter-spacing: 0;
      margin-bottom: 0;
      flex: 1;
      min-width: 0;
    }
    .sdq-palette__collapse {
      flex-shrink: 0;
      border: 1px solid var(--sdq-border-strong);
      background: var(--sdq-bg-surface);
      color: var(--sdq-text);
      border-radius: var(--sdq-radius-sm);
      min-width: 36px;
      min-height: 36px;
      display: inline-grid;
      place-items: center;
      padding: 0;
      cursor: pointer;
      font: 700 14px var(--g-font-body);
    }
    .sdq-palette__collapse:hover {
      background: var(--sdq-hover-bg);
    }
    .sdq-palette__section {
      margin-bottom: 14px;
    }
    .sdq-palette__category {
      display: flex;
      align-items: center;
      gap: 6px;
      font: 700 14px/1.2 var(--g-font-body);
      margin-bottom: 6px;
    }
    .sdq-palette__school { width: 18px; height: 18px; flex: none; }
    .sdq-palette__rarity {
      margin-left: auto;
      font: 500 12px var(--g-font-body);
      color: var(--g-dust);
    }
    .sdq-palette__list {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .sdq-palette__item {
      --rc: var(--g-normal);
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 40px;
      padding: 4px 8px;
      border-radius: var(--g-r-ctl);
      border: 1px solid var(--sdq-border);
      background: var(--sdq-bg-surface);
      font: 500 14px/1.2 var(--g-font-body);
      cursor: grab;
      user-select: none;
      -webkit-user-select: none;
      touch-action: manipulation;
    }
    .sdq-palette__item[data-rarity="magic"] { --rc: var(--g-magic); }
    .sdq-palette__item[data-rarity="rare"] { --rc: var(--g-rare); }
    .sdq-palette__item[data-rarity="unique"] { --rc: var(--g-unique); }
    .sdq-palette__item:hover { border-color: var(--g-arcane-hi); background: var(--g-stone-hi); }
    .sdq-palette__glyph {
      width: 28px; height: 28px; flex: none; display: grid; place-items: center;
      border-radius: 50%; background: var(--g-abyss); color: var(--rc);
      border: 1px solid color-mix(in srgb, var(--rc) 45%, transparent);
    }
    .sdq-palette__glyph svg { width: 20px; height: 20px; }
    .sdq-palette__name { color: var(--g-bone); }
    .sdq-palette__item:focus-visible {
      outline: 2px solid transparent;
      box-shadow: var(--g-focus);
    }
    .sdq-palette__item:active {
      cursor: grabbing;
      transform: scale(0.97);
      transition: transform 0.12s ease;
    }
    .sdq-palette__hint {
      display: none;
      font-size: 13px;
      color: var(--sdq-text-subtle);
      margin: -4px 0 10px;
      line-height: 1.35;
    }
    /* Desktop minimize: slim rail with toggle only */
    .sdq-palette.sdq-palette--collapsed {
      width: 52px;
      padding: 12px 6px;
      overflow: hidden;
    }
    .sdq-palette.sdq-palette--collapsed .sdq-palette__section {
      display: none;
    }
    .sdq-palette.sdq-palette--collapsed .sdq-palette__title {
      display: none;
    }
    .sdq-palette.sdq-palette--collapsed .sdq-palette__header {
      margin-bottom: 0;
      justify-content: center;
    }
    .sdq-palette.sdq-palette--collapsed .sdq-palette__collapse {
      padding: 6px 8px;
      width: 100%;
    }
  `;
  root.append(style);
}

function readComponentType(dataTransfer: DataTransfer): ComponentType | null {
  const raw =
    dataTransfer.getData(PALETTE_MIME_TYPE) || dataTransfer.getData('text/plain');
  return raw ? (raw as ComponentType) : null;
}

function attachDropTarget(dropTarget: HTMLElement): () => void {
  const onDragOver = (event: DragEvent) => {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    if (!event.dataTransfer) {
      return;
    }

    const type = readComponentType(event.dataTransfer);
    if (!type) {
      return;
    }

    dispatchPalettePlace(dropTarget, type, event.clientX, event.clientY, 'drag');
  };

  dropTarget.addEventListener('dragover', onDragOver);
  dropTarget.addEventListener('drop', onDrop);

  return () => {
    dropTarget.removeEventListener('dragover', onDragOver);
    dropTarget.removeEventListener('drop', onDrop);
  };
}

function isPhoneLayout(): boolean {
  return typeof window !== 'undefined' && window.innerWidth <= PHONE_MAX_WIDTH;
}

export function mountPalette(
  container: HTMLElement,
  options: MountPaletteOptions = {},
): PaletteHandle {
  const tier = options.tier ?? 1;
  const grouped = getComponentsByCategory(tier);

  injectPaletteStyles(document.head);

  const backdrop = document.createElement('div');
  backdrop.className = 'sdq-palette-backdrop';
  backdrop.setAttribute('data-testid', 'palette-backdrop');

  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'sdq-palette-fab';
  fab.setAttribute('data-testid', 'palette-fab');

  const palette = document.createElement('aside');
  palette.className = 'sdq-palette';
  palette.setAttribute('data-testid', 'component-palette');

  let userCollapsed = false;
  const closeDrawer = (): void => {
    applyPaletteCollapsed(true, isPhoneLayout());
  };

  const openDrawer = (): void => {
    applyPaletteCollapsed(false, isPhoneLayout());
  };

  const toggleDrawer = (): void => {
    if (palette.classList.contains('sdq-palette--collapsed')) {
      openDrawer();
    } else {
      closeDrawer();
    }
  };

  backdrop.addEventListener('click', closeDrawer);
  fab.addEventListener('click', openDrawer);

  const header = document.createElement('div');
  header.className = 'sdq-palette__header';

  const title = document.createElement('div');
  title.className = 'sdq-palette__title';

  const collapseBtn = document.createElement('button');
  collapseBtn.type = 'button';
  collapseBtn.className = 'sdq-palette__collapse';
  collapseBtn.setAttribute('data-testid', 'palette-collapse');
  collapseBtn.setAttribute('aria-expanded', 'true');
  collapseBtn.append(uiIcon('chevron-left'));
  collapseBtn.dataset.glyph = 'chevron-left';
  collapseBtn.addEventListener('click', () => {
    if (isPhoneLayout()) {
      closeDrawer();
      return;
    }
    const collapsed = !palette.classList.contains('sdq-palette--collapsed');
    userCollapsed = collapsed;
    applyPaletteCollapsed(collapsed, false);
    refreshChrome();
  });

  header.append(title, collapseBtn);
  palette.append(header);

  const hint = document.createElement('p');
  hint.className = 'sdq-palette__hint';
  hint.setAttribute('data-testid', 'palette-tap-hint');
  palette.append(hint);

  const refreshChrome = (): void => {
    fab.textContent = t('palette.fab');
    fab.setAttribute('aria-label', t('palette.fab'));
    title.textContent = t('palette.title');
    hint.textContent = t('palette.hint');
    const collapsed = palette.classList.contains('sdq-palette--collapsed');
    collapseBtn.setAttribute('aria-label', t('palette.collapse'));
    collapseBtn.title = t('palette.collapse');
    // Preserve collapse glyph after applyPaletteCollapsed may have set it.
    if (!collapsed && !isPhoneLayout()) {
      collapseBtn.append(uiIcon('chevron-left'));
  collapseBtn.dataset.glyph = 'chevron-left';
    }
  };
  refreshChrome();

  const onLocaleChange = (): void => {
    refreshChrome();
    for (const apply of rarityWords) apply();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
  }
  if (typeof window !== 'undefined' && window.innerWidth <= PHONE_MAX_WIDTH) {
    hint.style.display = 'block';
  }

  const rarityWords: Array<() => void> = [];
  let suppressClickUntil = 0;
  const items: HTMLLIElement[] = [];

  const placeFromKeyboard = (type: ComponentType): void => {
    const target = resolvePaletteDropTarget(options.dropTarget);
    if (!target) {
      return;
    }
    const center = visibleCenterOf(target, palette);
    dispatchPalettePlace(target, type, center.clientX, center.clientY, 'tap');
  };

  const focusItem = (index: number): void => {
    if (items.length === 0) return;
    const next = (index + items.length) % items.length;
    for (const [i, el] of items.entries()) {
      el.tabIndex = i === next ? 0 : -1;
    }
    items[next]?.focus();
  };

  for (const category of PALETTE_CATEGORY_ORDER) {
    const components = grouped.get(category);
    if (!components?.length) {
      continue;
    }

    const section = document.createElement('section');
    section.className = 'sdq-palette__section';
    section.setAttribute('data-category', category);

    const rarity = CATEGORY_RARITY[category];
    section.dataset.rarity = rarity;
    const heading = document.createElement('h3');
    heading.className = 'sdq-palette__category';
    heading.style.color = categoryColor(category);
    const headingName = document.createElement('span');
    headingName.setAttribute('data-palette-category', category);
    headingName.textContent = PALETTE_CATEGORY_LABELS[category];
    const headingRarity = document.createElement('span');
    headingRarity.className = 'sdq-palette__rarity';
    headingRarity.setAttribute('data-rarity-word', rarity);
    heading.append(schoolIcon(category, 'sdq-palette__school'), headingName, headingRarity);
    rarityWords.push(() => {
      headingName.textContent = t(`category.${category}`);
      headingRarity.textContent = t(`rarity.${rarity}`);
    });
    section.append(heading);

    const list = document.createElement('ul');
    list.className = 'sdq-palette__list';

    for (const meta of components) {
      const item = document.createElement('li');
      item.className = 'sdq-palette__item';
      item.draggable = true;
      item.setAttribute('data-component-type', meta.type);
      item.setAttribute('role', 'button');
      item.setAttribute('aria-label', tReplace('palette.addAria', { name: meta.label }));
      item.title = meta.label;
      item.tabIndex = items.length === 0 ? 0 : -1;
      item.dataset.rarity = rarity;
      const glyph = document.createElement('span');
      glyph.className = 'sdq-palette__glyph';
      glyph.append(runeIcon(meta.type));
      const name = document.createElement('span');
      name.className = 'sdq-palette__name';
      name.textContent = meta.label;
      item.append(glyph, name);
      items.push(item);

      item.addEventListener('keydown', (event: KeyboardEvent) => {
        const index = items.indexOf(item);
        switch (event.key) {
          case 'Enter':
          case ' ':
            event.preventDefault();
            placeFromKeyboard(meta.type);
            break;
          case 'ArrowDown':
          case 'ArrowRight':
            event.preventDefault();
            focusItem(index + 1);
            break;
          case 'ArrowUp':
          case 'ArrowLeft':
            event.preventDefault();
            focusItem(index - 1);
            break;
          case 'Home':
            event.preventDefault();
            focusItem(0);
            break;
          case 'End':
            event.preventDefault();
            focusItem(items.length - 1);
            break;
          default:
            break;
        }
      });

      item.addEventListener('dragstart', (event: DragEvent) => {
        if (!event.dataTransfer) {
          return;
        }
        suppressClickUntil = Date.now() + 500;
        event.dataTransfer.setData(PALETTE_MIME_TYPE, meta.type);
        // Some browsers only expose text/* during drop — keep a plain fallback.
        event.dataTransfer.setData('text/plain', meta.type);
        event.dataTransfer.effectAllowed = 'copy';
      });

      item.addEventListener('click', () => {
        if (Date.now() < suppressClickUntil) {
          return;
        }
        const coarse = isCoarsePointer();
        const phone = window.innerWidth <= PHONE_MAX_WIDTH;
        // HTML5 DnD is unreliable on touch — tap-to-add is the mobile path.
        if (!coarse && !phone) {
          return;
        }
        const target = resolvePaletteDropTarget(options.dropTarget);
        if (!target) {
          return;
        }
        const point = centerOf(target);
        dispatchPalettePlace(target, meta.type, point.clientX, point.clientY, 'tap');
        options.onTapPlace?.(meta.type);
        closeDrawer();
      });

      // Desktop keeps hover glossary; touch devices skip sticky tooltips on tap-add.
      if (!isCoarsePointer()) {
        bindComponentTooltip(item, meta.type);
      }

      list.append(item);
    }

    section.append(list);
    palette.append(section);
  }

  container.append(backdrop, fab, palette);
  const applyRarityWords = (): void => {
    for (const apply of rarityWords) apply();
  };
  applyRarityWords();

  const detachDropTarget = options.dropTarget
    ? attachDropTarget(options.dropTarget)
    : () => undefined;

  if (isPhoneLayout()) {
    closeDrawer();
  }

  return {
    root: palette,
    fab,
    backdrop,
    open: openDrawer,
    close: closeDrawer,
    toggle: toggleDrawer,
    isOpen: () => !palette.classList.contains('sdq-palette--collapsed'),
    setVisible(visible: boolean) {
      palette.hidden = !visible;
      fab.hidden = !visible;
      backdrop.hidden = !visible;
      if (!visible) {
        closeDrawer();
      } else if (!isPhoneLayout() && !userCollapsed) {
        openDrawer();
      }
    },
    destroy() {
      detachDropTarget();
      if (typeof window !== 'undefined') {
        window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
      }
      backdrop.remove();
      fab.remove();
      palette.remove();
    },
  };
}
