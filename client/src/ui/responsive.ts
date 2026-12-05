import { t } from '../i18n/t';
import { uiIcon } from '../theme/runes';
import { BP, bandFor } from './breakpoints';

export const TABLET_MAX_WIDTH = 1024;
/** Touch layouts (bottom sheets, drawer Grimório) run up to the phone band of MOBILE.md §1. */
export const PHONE_MAX_WIDTH = BP.phoneMaxWidth;
export const LAYOUT_TABLET_CLASS = 'sdq-layout--tablet';
export const LAYOUT_PHONE_CLASS = 'sdq-layout--phone';
export const PALETTE_COLLAPSED_CLASS = 'sdq-palette--collapsed';

export interface ResponsiveController {
  applyWidth(width: number): void;
  isTablet(): boolean;
  isPhone(): boolean;
  setPaletteCollapsed(collapsed: boolean): void;
  isPaletteCollapsed(): boolean;
  dispose(): void;
}

export function isCoarsePointer(
  matchMediaFn: (query: string) => MediaQueryList = (q) => window.matchMedia(q),
): boolean {
  try {
    return matchMediaFn('(pointer: coarse)').matches || matchMediaFn('(hover: none)').matches;
  } catch {
    return false;
  }
}

function injectResponsiveStyles(): void {
  if (document.getElementById('sdq-responsive-styles')) {
    return;
  }
  const style = document.createElement('style');
  style.id = 'sdq-responsive-styles';
  style.textContent = `
    .sdq-layout--tablet .sdq-palette {
      width: 100%;
      height: auto;
      max-height: 40vh;
      border-right: none;
      border-bottom: 1px solid var(--sdq-border);
    }
    .sdq-layout--tablet .sdq-palette.sdq-palette--collapsed {
      width: 100%;
      max-height: 44px;
      overflow: hidden;
    }
    .sdq-layout--tablet .sdq-palette.sdq-palette--collapsed .sdq-palette__section {
      display: none;
    }
    .sdq-layout--tablet .sdq-briefing,
    .sdq-layout--tablet .sdq-requirements,
    .sdq-layout--tablet .sdq-properties {
      left: 8px !important;
      right: 8px !important;
      width: auto !important;
      max-width: none !important;
    }

    /* Phone: left overlay drawer (canvas-first) */
    .sdq-palette-fab,
    .sdq-palette-backdrop {
      display: none;
    }
    .sdq-layout--phone .sdq-palette-fab {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      position: fixed;
      top: auto;
      left: 12px;
      bottom: calc(16px + env(safe-area-inset-bottom, 0px));
      z-index: 19;
      min-height: 48px;
      padding: 12px 16px;
      border-radius: var(--sdq-radius, 10px);
      border: 1px solid var(--sdq-accent-border, rgba(196, 147, 234,0.35));
      background: var(--sdq-bg-elevated);
      color: var(--sdq-accent);
      font: 600 12px var(--sdq-font);
      letter-spacing: 0.06em;
      cursor: pointer;
      touch-action: manipulation;
      box-shadow: var(--sdq-shadow);
    }
    .sdq-layout--phone .sdq-palette-fab::before {
      content: "▦";
      font-size: 14px;
    }
    html.sdq-layout--phone:not(.sdq-palette-is-collapsed) .sdq-palette-fab {
      display: none;
    }
    .sdq-layout--phone .sdq-palette-backdrop {
      position: fixed;
      inset: 0;
      z-index: 21;
      background: rgba(6, 5, 9, 0.55);
    }
    html.sdq-layout--phone:not(.sdq-palette-is-collapsed) .sdq-palette-backdrop {
      display: block;
    }
    .sdq-layout--phone .sdq-palette {
      top: 0;
      bottom: 0;
      left: 0;
      right: auto;
      width: min(340px, 92vw) !important;
      height: 100% !important;
      max-height: none !important;
      padding: calc(12px + env(safe-area-inset-top, 0px)) 12px calc(16px + env(safe-area-inset-bottom, 0px))
        calc(12px + var(--sdq-problem-tab-width, 32px));
      border-right: 1px solid var(--sdq-border);
      border-top: none;
      border-bottom: none;
      z-index: 22;
      background: var(--sdq-bg-elevated);
      box-shadow: var(--sdq-shadow);
      transform: translateX(-105%);
      transition: transform 0.22s ease, visibility 0.22s ease;
      overflow-y: auto;
    }
    .sdq-layout--phone .sdq-palette:not(.sdq-palette--collapsed) {
      transform: translateX(0);
      visibility: visible;
    }
    .sdq-layout--phone .sdq-palette.sdq-palette--collapsed {
      pointer-events: none;
      visibility: hidden;
    }
    .sdq-layout--phone .sdq-palette.sdq-palette--collapsed .sdq-palette__section,
    .sdq-layout--phone .sdq-palette.sdq-palette--collapsed .sdq-palette__hint {
      display: none;
    }
    .sdq-layout--phone .sdq-palette:not(.sdq-palette--collapsed) {
      pointer-events: auto;
    }
    .sdq-layout--phone .sdq-palette__header {
      margin-bottom: 8px;
    }
    .sdq-layout--phone .sdq-palette__title::after {
      content: none;
    }
    .sdq-layout--phone .sdq-palette__hint {
      display: block;
      font-size: 12px;
      color: var(--sdq-text-subtle);
      margin-bottom: 12px;
      line-height: 1.4;
    }
    .sdq-layout--phone .sdq-palette__collapse {
      min-width: 44px;
      min-height: 44px;
      padding: 8px 12px;
      font-size: 16px;
    }
    .sdq-layout--phone .sdq-palette__list {
      flex-direction: column;
      gap: 6px;
    }
    .sdq-layout--phone .sdq-palette__item {
      min-height: 44px;
      padding: 10px 12px;
      font-size: 13px;
      display: flex;
      align-items: center;
      cursor: pointer;
      touch-action: manipulation;
    }
    .sdq-layout--phone .sdq-palette__section {
      margin-bottom: 12px;
    }

    .sdq-layout--phone .sdq-blueprint-link-hint {
      top: calc(200px + env(safe-area-inset-top, 0px));
    }
    .sdq-layout--phone .sdq-node__handle {
      width: 18px;
      height: 18px;
    }
    .sdq-layout--phone .sdq-node__handle--in { left: -10px; }
    .sdq-layout--phone .sdq-node__handle--out { right: -10px; }
    .sdq-layout--phone .sdq-node__handle::after {
      content: "";
      position: absolute;
      inset: -14px;
    }
    .sdq-layout--phone .sdq-node__rep-btn {
      width: 36px;
      height: 36px;
      font-size: 16px;
    }
    .sdq-layout--phone .sdq-node__delete {
      display: inline-flex !important;
    }
    .sdq-layout--phone .sdq-node__details {
      min-width: 36px;
      min-height: 36px;
      font-size: 14px;
    }

    /* Phone: full-screen phase panels */
    .sdq-layout--phone .sdq-briefing,
    .sdq-layout--phone .sdq-requirements {
      padding: max(12px, env(safe-area-inset-top)) 12px calc(16px + env(safe-area-inset-bottom));
      align-items: flex-start;
    }
    .sdq-layout--phone .sdq-briefing__card,
    .sdq-layout--phone .sdq-requirements__card {
      width: 100%;
      max-height: none;
      margin-top: 48px;
    }
    .sdq-layout--phone .sdq-phase-back {
      position: fixed;
      top: max(10px, env(safe-area-inset-top));
      left: 10px;
      z-index: 30;
    }
    .sdq-layout--phone .sdq-phase-back--in-header {
      position: static;
    }
  `;
  document.head.appendChild(style);
}

export function syncPaletteCollapseButton(collapsed: boolean, phoneMode: boolean): void {
  const btn = document.querySelector(
    '[data-testid="palette-collapse"]',
  ) as HTMLButtonElement | null;
  if (!btn) {
    return;
  }
  const glyph = phoneMode ? 'close' : collapsed ? 'chevron-right' : 'chevron-left';
  btn.replaceChildren(uiIcon(glyph));
  btn.dataset.glyph = glyph;
  btn.title = t('palette.collapse');
  btn.setAttribute('aria-label', t('palette.collapse'));
  btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
}

export function applyPaletteCollapsed(collapsed: boolean, phoneMode?: boolean): void {
  const phone =
    phoneMode ??
    document.documentElement.classList.contains(LAYOUT_PHONE_CLASS);
  const palette = document.querySelector('.sdq-palette');
  palette?.classList.toggle(PALETTE_COLLAPSED_CLASS, collapsed);
  document.documentElement.classList.toggle('sdq-palette-is-collapsed', collapsed);
  syncPaletteCollapseButton(collapsed, phone);
}

const viewportHeight = (): number => (typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 800);

/** Phone = either touch layout (portrait or landscape), decided like the CSS (MOBILE.md §1). */
export function isPhoneSize(width: number, height: number = viewportHeight()): boolean {
  return bandFor(width, height) !== 'desktop';
}

export function applyLayoutForWidth(
  width: number,
  root: HTMLElement = document.documentElement,
  height: number = viewportHeight(),
): boolean {
  injectResponsiveStyles();
  const phone = isPhoneSize(width, height);
  const tablet = phone || width <= TABLET_MAX_WIDTH;
  root.classList.toggle(LAYOUT_TABLET_CLASS, tablet);
  root.classList.toggle(LAYOUT_PHONE_CLASS, phone);
  return tablet;
}

export function startResponsiveLayout(options?: {
  root?: HTMLElement;
  getWidth?: () => number;
  getHeight?: () => number;
}): ResponsiveController {
  const root = options?.root ?? document.documentElement;
  const getWidth = options?.getWidth ?? (() => window.innerWidth);
  const getHeight = options?.getHeight ?? viewportHeight;
  const phoneNow = (width = getWidth()): boolean => isPhoneSize(width, getHeight());
  let tablet = applyLayoutForWidth(getWidth(), root, getHeight());
  let phone = phoneNow();
  let paletteCollapsed = false;
  let didInitPhoneCollapse = false;

  const setPaletteCollapsed = (collapsed: boolean): void => {
    paletteCollapsed = collapsed;
    applyPaletteCollapsed(collapsed, phoneNow());
  };

  const maybeCollapsePhonePalette = (): void => {
    phone = phoneNow();
    if (phone && !didInitPhoneCollapse) {
      didInitPhoneCollapse = true;
      setPaletteCollapsed(true);
    }
    if (!phone) {
      didInitPhoneCollapse = false;
    }
  };

  const onResize = (): void => {
    tablet = applyLayoutForWidth(getWidth(), root, getHeight());
    phone = phoneNow();
    if (!tablet) {
      setPaletteCollapsed(false);
      didInitPhoneCollapse = false;
    } else {
      maybeCollapsePhonePalette();
    }
  };

  window.addEventListener('resize', onResize);
  maybeCollapsePhonePalette();

  return {
    applyWidth(width: number) {
      tablet = applyLayoutForWidth(width, root, getHeight());
      phone = phoneNow(width);
      if (!tablet) {
        setPaletteCollapsed(false);
        didInitPhoneCollapse = false;
      } else {
        maybeCollapsePhonePalette();
      }
    },
    isTablet: () => tablet,
    isPhone: () => phone,
    setPaletteCollapsed,
    isPaletteCollapsed: () => paletteCollapsed,
    dispose() {
      window.removeEventListener('resize', onResize);
      root.classList.remove(LAYOUT_TABLET_CLASS, LAYOUT_PHONE_CLASS);
      setPaletteCollapsed(false);
      document.documentElement.classList.remove('sdq-palette-is-collapsed');
    },
  };
}
