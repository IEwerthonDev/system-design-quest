import type { SessionHeader } from './session-header';
import { getLocale, LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { t } from '../i18n/t';
import { uiIcon } from '../theme/runes';

/**
 * Canvas layout v2 (DESIGN §B.4, AD-049): header grid on top, palette on the left, a tabbed
 * panel column on the right that never covers nodes, and the simulation dock under the canvas.
 * ≤900px: bottom tab bar with labelled buttons and bottom sheets instead of FABs.
 */
export type CanvasTabId = 'incident' | 'findings' | 'metrics' | 'mentor' | 'workload' | 'chaos' | 'component';

export interface CanvasPanelTab {
  id: CanvasTabId;
  labelKey: string;
  root: HTMLElement;
  open?: () => void;
  close?: () => void;
}

export interface CanvasMenuItem {
  element: HTMLElement;
  /** Only shown on phone layouts (e.g. Problema, which lives in the header on desktop). */
  phoneOnly?: boolean;
}

export interface MountCanvasLayoutOptions {
  header: SessionHeader;
  tabs: CanvasPanelTab[];
  simControls: HTMLElement;
  zoomBar?: HTMLElement | null;
  historyBar?: HTMLElement | null;
  submit?: HTMLElement | null;
  problemButton?: HTMLElement | null;
  menuItems: CanvasMenuItem[];
  onOpenPalette(): void;
  onClosePalette?(): void;
  isPhone?: () => boolean;
}

export interface CapacityReadout {
  /** null → empty drawing */
  maxRps: number | null;
  currentRps: number;
  bottleneck: string | null;
  ceiling?: boolean;
}

export interface CanvasLayout {
  panel: HTMLElement;
  dock: HTMLElement;
  tabbar: HTMLElement;
  setActive(active: boolean): void;
  selectTab(id: CanvasTabId): void;
  getSelectedTab(): CanvasTabId | null;
  setPanelOpen(open: boolean): void;
  isPanelOpen(): boolean;
  isSheetOpen(): boolean;
  closeSheet(): void;
  closeMenu(): boolean;
  setBadge(id: CanvasTabId, count: number): void;
  /** Hides a tab (and its rail button); a hidden selected tab falls back to the first visible one. */
  setTabHidden(id: CanvasTabId, hidden: boolean): void;
  /** Phone: a one-time badge on Painéis without opening the sheet (incident start). */
  flagPanels(on: boolean): void;
  setCapacity(readout: CapacityReadout): void;
  setCost(monthlyUsd: number | null): void;
  /** Submeter: header corner on desktop, last tab-bar slot on phones. */
  attachSubmit(el: HTMLElement): void;
  destroy(): void;
}

export const CANVAS_LAYOUT_CLASS = 'sdq-cv-on';
export const CANVAS_PANEL_CLOSED_CLASS = 'sdq-cv-panel-closed';
export const CANVAS_NO_PANEL_CLASS = 'sdq-cv-no-panel';

export function formatRpsNumber(rps: number, locale: string): string {
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR', {
    maximumFractionDigits: 0,
  }).format(Math.round(rps));
}

/** Text of the capacity readout next to the traffic slider ("Aguenta até N RPS; gargalo: X"). */
export function capacityText(readout: CapacityReadout, locale: string): { text: string; over: boolean } {
  if (readout.maxRps == null) {
    return { text: t('canvas.capacity.empty'), over: false };
  }
  if (readout.maxRps < 1 && readout.bottleneck) {
    return {
      text: `${t('canvas.capacity.over')} ${t('canvas.capacity.bottleneckOnly').replace('{node}', readout.bottleneck)}`,
      over: true,
    };
  }
  const rps = formatRpsNumber(readout.maxRps, locale);
  if (readout.ceiling || !readout.bottleneck) {
    return { text: t('canvas.capacity.ceiling').replace('{rps}', rps), over: false };
  }
  const base = t('canvas.capacity.ok').replace('{rps}', rps).replace('{node}', readout.bottleneck);
  const over = readout.currentRps > readout.maxRps;
  return { text: over ? `${t('canvas.capacity.over')} ${base}` : base, over };
}

function injectStyles(): void {
  if (document.getElementById('sdq-canvas-layout-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-canvas-layout-styles';
  style.textContent = `
    :root {
      --cv-top: calc(56px + env(safe-area-inset-top, 0px));
      --cv-left: 248px;
      --cv-right: 400px;
      --cv-dock: 64px;
      --cv-tabbar: 0px;
    }
    html.sdq-palette-is-collapsed { --cv-left: 52px; }
    html.${CANVAS_PANEL_CLOSED_CLASS} { --cv-right: 76px; }
    html.${CANVAS_NO_PANEL_CLASS} { --cv-right: 0px; }
    html.${CANVAS_LAYOUT_CLASS} #blueprint-root {
      top: var(--cv-top);
      left: var(--cv-left);
      right: var(--cv-right);
      bottom: calc(var(--cv-dock) + var(--cv-tabbar));
    }
    html.${CANVAS_LAYOUT_CLASS} .sdq-palette {
      top: var(--cv-top);
      height: auto;
      max-height: none;
      bottom: 0;
      width: 248px;
      padding-left: 12px;
      border-bottom: 0;
      border-right: 1px solid var(--g-line-iron);
    }
    html.${CANVAS_LAYOUT_CLASS} .sdq-palette.sdq-palette--collapsed { width: 52px; padding: 12px 6px; }
    html.${CANVAS_LAYOUT_CLASS} .sdq-problem-tab { display: none !important; }
    .sdq-mentor-fab,
    .sdq-workload-fab,
    .sdq-live-metrics-fab,
    .sdq-chaos-lab-fab,
    html.${CANVAS_LAYOUT_CLASS} .sdq-mentor-backdrop,
    html.${CANVAS_LAYOUT_CLASS} .sdq-workload-backdrop,
    html.${CANVAS_LAYOUT_CLASS} .sdq-live-metrics-backdrop,
    html.${CANVAS_LAYOUT_CLASS} .sdq-chaos-lab-backdrop,
    html.${CANVAS_LAYOUT_CLASS} .sdq-palette-fab { display: none !important; }

    .sdq-cv-panel {
      position: fixed;
      top: var(--cv-top);
      right: 0;
      bottom: 0;
      width: 400px;
      z-index: 12;
      display: flex;
      flex-direction: column;
      background: var(--g-crypt);
      border-left: 1px solid var(--g-line-iron);
      font-family: var(--g-font-body);
      color: var(--g-bone);
    }
    .sdq-cv-panel[hidden], .sdq-cv-dock[hidden], .sdq-cv-tabbar[hidden] { display: none !important; }
    .sdq-cv-panel__head {
      display: flex;
      align-items: flex-end;
      gap: 4px;
      padding: 0 4px 0 8px;
      border-bottom: 1px solid var(--g-line-iron);
    }
    .sdq-cv-panel__tabs {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
    }
    /* Contextual tabs (Incidente, Componente) get their own row so the five fixed tabs never scroll. */
    .sdq-cv-panel__tabrow {
      display: flex;
      flex-wrap: wrap;
      gap: 2px;
      min-width: 0;
    }
    .sdq-cv-panel__tabrow[hidden] { display: none; }
    .sdq-cv-panel__tabrow--context { border-bottom: 1px solid var(--g-line-iron); }
    .sdq-cv-tab {
      flex: none;
      min-height: var(--g-touch);
      padding: 0 8px;
      background: none;
      border: 0;
      border-bottom: 2px solid transparent;
      color: var(--g-ash);
      font: 700 15px var(--g-font-body);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .sdq-cv-tab:hover { color: var(--g-bone); }
    .sdq-cv-tab[aria-selected="true"] { color: var(--g-bone); border-bottom-color: var(--g-arcane); }
    .sdq-cv-tab[hidden], .sdq-cv-rail button[hidden] { display: none !important; }
    .sdq-cv-tab[data-tab="incident"] { color: var(--g-hot); }
    .sdq-cv-tab[data-tab="incident"][aria-selected="true"] { color: var(--g-bone); border-bottom-color: var(--g-hot); }
    .sdq-cv-badge {
      min-width: 20px;
      height: 20px;
      padding: 0 5px;
      display: inline-grid;
      place-items: center;
      font: 700 11px var(--g-font-mono);
      color: var(--g-ink);
      background: var(--g-warn);
      border-radius: var(--g-r-badge);
    }
    .sdq-cv-badge[hidden] { display: none; }
    .sdq-cv-iconbtn {
      flex: none;
      width: var(--g-touch);
      height: var(--g-touch);
      display: inline-grid;
      place-items: center;
      background: none;
      border: 1px solid transparent;
      border-radius: var(--g-r-ctl);
      color: var(--g-ash);
      cursor: pointer;
      font: 700 18px/1 var(--g-font-body);
    }
    .sdq-cv-iconbtn:hover { color: var(--g-bone); background: var(--g-stone); border-color: var(--g-line-iron); }
    .sdq-cv-iconbtn svg { width: 20px; height: 20px; }
    .sdq-cv-panel__body {
      flex: 1;
      min-height: 0;
      overflow: auto;
      overscroll-behavior: contain;
      padding: 12px;
    }
    .sdq-cv-panel__body > [data-cv-tab] {
      position: static !important;
      inset: auto !important;
      width: auto !important;
      max-width: none !important;
      max-height: none !important;
      transform: none !important;
      visibility: visible !important;
      pointer-events: auto !important;
      box-shadow: none !important;
      border: 0 !important;
      border-radius: 0 !important;
      padding: 0 !important;
      margin: 0 !important;
      background: transparent !important;
      overflow: visible !important;
      font-size: 14px;
    }
    .sdq-cv-panel__body > [data-cv-tab]:not([data-cv-active]) { display: none !important; }
    .sdq-cv-panel__body > [data-cv-tab],
    .sdq-cv-panel__body > [data-cv-tab] :is(p, li, h3, h4, label, button, summary, span, div):not([class*="value"]):not([class*="num"]):not([class*="metric"]):not([class*="stat"]):not(code) {
      font-family: var(--g-font-body);
      letter-spacing: 0;
    }
    .sdq-cv-panel__body [class$="__collapse"] { display: none !important; }
    .sdq-cv-panel__body [class$="__title"]:first-child { display: none; }
    .sdq-cv-rail {
      display: none;
      flex-direction: column;
      gap: 4px;
      padding: 8px 6px;
      overflow-y: auto;
    }
    html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-panel { width: 76px; }
    html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-panel__head,
    html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-panel__body { display: none; }
    html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-rail { display: flex; }
    .sdq-cv-rail button {
      min-height: 52px;
      padding: 4px 2px;
      display: grid;
      place-items: center;
      gap: 2px;
      background: none;
      border: 1px solid transparent;
      border-radius: var(--g-r-ctl);
      color: var(--g-ash);
      font: 700 12px/1.1 var(--g-font-body);
      cursor: pointer;
      text-align: center;
    }
    .sdq-cv-rail button:hover { color: var(--g-bone); background: var(--g-stone); border-color: var(--g-line-iron); }

    .sdq-cv-dock {
      position: fixed;
      left: var(--cv-left);
      right: var(--cv-right);
      bottom: var(--cv-tabbar);
      height: var(--cv-dock);
      z-index: 12;
      display: flex;
      align-items: center;
      gap: 16px;
      padding: 0 12px;
      background: var(--g-crypt);
      border-top: 1px solid var(--g-line-iron);
      font-family: var(--g-font-body);
    }
    .sdq-cv-dock > .sdq-sim-controls { flex: 0 0 auto; }
    /* "80% leitura" already names the split; the slider keeps "Leitura/escrita" as its aria-label */
    .sdq-cv-dock .sdq-sim-controls__field:last-of-type label span:first-child { display: none; }
    .sdq-cv-dock { container-type: inline-size; container-name: cvdock; }
    @container cvdock (max-width: 980px) {
      .sdq-cv-dock .sdq-sim-controls__field:first-of-type { display: none; }
    }
    @container cvdock (max-width: 820px) {
      .sdq-cv-dock [data-testid="canvas-zoom-in"],
      .sdq-cv-dock [data-testid="canvas-zoom-out"],
      .sdq-cv-zoom-value { display: none; }
      .sdq-cv-capacity { font-size: 13px; line-height: 1.2; }
      .sdq-cv-dock .sdq-sim-controls__field { min-width: 104px; flex-basis: 110px; }
    }
    .sdq-cv-capacity {
      flex: 1 1 0;
      min-width: 0;
      margin: 0;
      padding-left: 12px;
      border-left: 1px solid var(--g-line-iron);
      font: 500 14px/1.25 var(--g-font-body);
      color: var(--g-ash);
    }
    .sdq-cv-capacity[data-over="true"] { color: var(--g-hot); }
    .sdq-cv-capacity b { font: 600 13px var(--g-font-mono); color: inherit; }
    .sdq-cv-dock .sdq-blueprint-zoom {
      position: static;
      flex: none;
      display: flex;
      flex-direction: row;
      align-items: center;
      gap: 4px;
    }
    .sdq-cv-dock .sdq-blueprint-zoom button {
      width: auto;
      white-space: nowrap;
      min-width: 36px;
      height: 36px;
      padding: 0 8px;
      border-radius: var(--g-r-ctl);
      border: 1px solid var(--g-line-rune);
      background: var(--g-stone);
      color: var(--g-bone);
      font: 700 15px var(--g-font-body);
      cursor: pointer;
    }
    .sdq-cv-dock .sdq-blueprint-zoom button:hover { border-color: var(--g-arcane-hi); background: var(--g-stone-hi); }
    .sdq-cv-zoom-value { min-width: 44px; text-align: center; font: 600 12px var(--g-font-mono); color: var(--g-ash); }

    .sdq-session-header .sdq-blueprint-history {
      position: static;
      display: flex;
      flex-direction: row;
      gap: 4px;
    }
    .sdq-session-header .sdq-blueprint-history button {
      min-width: 0;
      min-height: 36px;
      padding: 0 10px;
      font: 700 14px var(--g-font-body);
    }
    .sdq-session-header .sdq-submit-bar {
      position: static;
      transform: none;
      flex-direction: row;
      z-index: auto;
    }
    .sdq-submit-bar .sdq-submit-bar__button {
      min-height: var(--g-touch);
      padding: 0 18px;
      background: var(--g-parchment);
      border: 1px solid var(--g-parchment);
      color: var(--g-ink);
      border-radius: var(--g-r-ctl);
      font: 700 15px/1 var(--g-font-body);
      cursor: pointer;
    }
    .sdq-submit-bar .sdq-submit-bar__button:hover:not(:disabled) { background: var(--g-parchment-hi); border-color: var(--g-parchment-hi); }
    .sdq-session-header .sdq-submit-bar__error,
    .sdq-cv-tabbar .sdq-submit-bar__error {
      position: fixed;
      right: 12px;
      top: calc(var(--cv-top) + 8px);
      z-index: 40;
      max-width: 340px;
      background: var(--g-hot-night);
      border: 1px solid var(--g-hot);
      color: var(--g-bone);
      box-shadow: var(--g-float);
    }
    .sdq-cv-tabbar .sdq-submit-bar__error { top: auto; bottom: calc(var(--cv-tabbar) + var(--cv-dock) + 8px); left: 12px; }
    .sdq-cv-status-cost {
      display: inline-flex;
      align-items: baseline;
      gap: 6px;
      white-space: nowrap;
    }
    .sdq-cv-status-cost b { font: 600 14px var(--g-font-mono); color: var(--g-unique); }
    .sdq-cv-status-cost svg { width: 16px; height: 16px; color: var(--g-unique); align-self: center; }
    .sdq-session-header .sdq-timer { border-color: var(--g-line-rune); color: var(--g-bone); }
    .sdq-header-btn {
      min-height: 36px;
      padding: 0 12px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: var(--g-stone);
      border: 1px solid var(--g-line-rune);
      border-radius: var(--g-r-ctl);
      color: var(--g-bone);
      font: 700 14px var(--g-font-body);
      cursor: pointer;
      white-space: nowrap;
    }
    .sdq-header-btn:hover { border-color: var(--g-arcane-hi); background: var(--g-stone-hi); }
    .sdq-versions-btn__count { font: 600 13px var(--g-font-mono); color: var(--g-ash); }
    .sdq-versions-btn__count:empty { display: none; }
    .sdq-session-header .sdq-phase-back--in-header {
      min-height: 36px;
      padding: 0 10px;
    }

    .sdq-cv-more { position: relative; }
    .sdq-cv-menu {
      position: absolute;
      top: calc(100% + 6px);
      right: 0;
      z-index: 40;
      min-width: 240px;
      display: grid;
      gap: 2px;
      padding: 6px;
      background: var(--g-crypt);
      border: 1px solid var(--g-line-rune);
      border-radius: var(--g-r-panel);
      box-shadow: var(--g-float);
    }
    .sdq-cv-menu[hidden] { display: none; }
    .sdq-cv-menu > *,
    .sdq-cv-menu .sdq-settings-root > button {
      width: 100%;
      min-height: var(--g-touch);
      display: flex;
      align-items: center;
      padding: 0 12px;
      background: none;
      border: 0;
      border-radius: var(--g-r-ctl);
      color: var(--g-bone);
      font: 500 15px var(--g-font-body);
      text-align: left;
      text-decoration: none;
      cursor: pointer;
    }
    .sdq-cv-menu > *:hover,
    .sdq-cv-menu .sdq-settings-root > button:hover { background: var(--g-stone-hi); }
    .sdq-cv-menu .sdq-settings-root { display: block; padding: 0; min-height: 0; }
    .sdq-cv-menu .sdq-settings-panel {
      position: static;
      width: auto;
      margin: 4px 0;
      box-shadow: none;
      background: var(--g-stone);
      border-color: var(--g-line-iron);
      font: 15px var(--g-font-body);
    }
    .sdq-cv-menu [data-phone-only] { display: none; }

    .sdq-cv-scrim { display: none; }
    .sdq-cv-tabbar { display: none; }

    /* 1101–1279: the Grimório becomes an icon column; names stay in the tooltip and aria-label. */
    @media (min-width: 1101px) and (max-width: 1279px) {
      :root { --cv-left: 64px; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette:not(.sdq-palette--collapsed) { width: 64px; padding: 8px 6px; overflow-x: hidden; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette:not(.sdq-palette--collapsed) :is(.sdq-palette__name, .sdq-palette__title, .sdq-palette__hint, .sdq-palette__rarity) { display: none !important; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette:not(.sdq-palette--collapsed) .sdq-palette__category { font-size: 0; justify-content: center; padding: 6px 0 2px; border-top: 1px solid var(--g-line-iron); }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette:not(.sdq-palette--collapsed) .sdq-palette__category svg { width: 16px; height: 16px; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette:not(.sdq-palette--collapsed) .sdq-palette__item { justify-content: center; padding: 0; min-height: var(--g-touch); gap: 0; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette:not(.sdq-palette--collapsed) .sdq-palette__header { justify-content: center; }
    }

    @media (max-width: 1100px) and (min-width: 901px) {
      :root { --cv-right: 76px; }
      html:not(.${CANVAS_PANEL_CLOSED_CLASS}) .sdq-cv-panel { box-shadow: var(--g-float); z-index: 16; }
    }

    @media (max-width: 900px) {
      :root {
        --cv-top: calc(52px + env(safe-area-inset-top, 0px));
        --cv-left: 0px;
        --cv-right: 0px;
        --cv-dock: 156px;
        --cv-tabbar: calc(64px + env(safe-area-inset-bottom, 0px));
      }
      html.sdq-palette-is-collapsed, html.${CANVAS_PANEL_CLOSED_CLASS} { --cv-left: 0px; --cv-right: 0px; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette {
        top: auto !important;
        bottom: 0 !important;
        left: 0 !important;
        right: 0 !important;
        width: 100% !important;
        height: 70dvh !important;
        max-height: 70dvh !important;
        padding: 8px 12px calc(16px + env(safe-area-inset-bottom, 0px)) !important;
        border-top: 1px solid var(--g-line-rune);
        border-right: 0 !important;
        border-radius: 8px 8px 0 0;
        transform: translateY(105%) !important;
        transition: transform 0.22s var(--g-ease), visibility 0.22s;
        z-index: 30 !important;
        box-shadow: var(--g-float);
      }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette:not(.sdq-palette--collapsed) { transform: translateY(0) !important; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette-backdrop { z-index: 29 !important; }
      .sdq-cv-panel,
      html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-panel {
        top: auto;
        left: 0;
        right: 0;
        bottom: 0;
        width: 100%;
        height: 70dvh;
        z-index: 30;
        border-left: 0;
        border-top: 1px solid var(--g-line-rune);
        border-radius: 8px 8px 0 0;
        box-shadow: var(--g-float);
        transform: translateY(105%);
        visibility: hidden;
        transition: transform 0.22s var(--g-ease), visibility 0.22s;
      }
      html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-panel__head,
      html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-panel__body { display: flex; }
      html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-panel__body { display: block; }
      html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-rail { display: none; }
      .sdq-cv-panel[data-sheet-open="true"] { transform: translateY(0); visibility: visible; }
      .sdq-cv-panel__head::before {
        content: "";
        position: absolute;
        top: 6px;
        left: 50%;
        width: 40px;
        height: 4px;
        margin-left: -20px;
        border-radius: 2px;
        background: var(--g-line-rune);
      }
      .sdq-cv-panel__head { position: relative; padding-top: 14px; }
      .sdq-cv-scrim[data-open="true"] {
        display: block;
        position: fixed;
        inset: 0;
        z-index: 29;
        background: rgba(10, 8, 16, 0.6);
      }
      .sdq-cv-dock {
        flex-wrap: wrap;
        align-content: center;
        gap: 6px 10px;
        padding: 6px 10px;
      }
      .sdq-cv-dock > .sdq-sim-controls { flex: 1 1 100%; }
      /* telefone: desfaz o tamanho fixo do @container cvdock (max-width: 820px) dos 1280px —
         cada slider ocupa a largura útil na própria linha, com alvo de toque de 44px */
      .sdq-cv-dock .sdq-sim-controls__field { min-width: 0; flex-basis: calc(100% - 100px); }
      .sdq-cv-dock .sdq-sim-controls__field:last-of-type { flex-basis: 100%; }
      .sdq-cv-dock .sdq-sim-controls__field:last-of-type label span:first-child { display: inline; }
      .sdq-cv-dock .sdq-sim-controls input[type="range"] { min-height: var(--g-touch); }
      .sdq-cv-capacity { flex: 1 1 0; min-width: 0; font-size: 13px; padding-left: 0; border-left: 0; }
      .sdq-cv-dock .sdq-blueprint-zoom button { min-width: var(--g-touch); height: var(--g-touch); }
      .sdq-cv-dock .sdq-blueprint-zoom [data-testid="canvas-zoom-in"],
      .sdq-cv-dock .sdq-blueprint-zoom [data-testid="canvas-zoom-out"],
      .sdq-cv-zoom-value { display: none; }
      .sdq-cv-tabbar {
        position: fixed;
        left: 0;
        right: 0;
        bottom: 0;
        z-index: 20;
        height: var(--cv-tabbar);
        padding: 0 4px env(safe-area-inset-bottom, 0px);
        display: grid;
        grid-template-columns: repeat(5, minmax(0, 1fr));
        gap: 2px;
        align-items: center;
        background: var(--g-crypt);
        border-top: 1px solid var(--g-line-iron);
      }
      .sdq-cv-tabbar .sdq-blueprint-history,
      .sdq-cv-tabbar .sdq-submit-bar { display: contents; }
      .sdq-cv-tabbar > button,
      .sdq-cv-tabbar .sdq-blueprint-history button,
      .sdq-cv-tabbar .sdq-submit-bar .sdq-submit-bar__button {
        position: relative;
        min-width: 0;
        min-height: 56px;
        height: 56px;
        padding: 4px 2px;
        display: grid;
        place-items: center;
        gap: 2px;
        background: none;
        border: 1px solid transparent;
        border-radius: var(--g-r-ctl);
        color: var(--g-ash);
        font: 700 12px/1.1 var(--g-font-body);
        text-align: center;
        cursor: pointer;
        touch-action: manipulation;
      }
      .sdq-cv-tabbar svg { width: 22px; height: 22px; }
      .sdq-cv-tabbar .sdq-submit-bar .sdq-submit-bar__button {
        background: var(--g-parchment);
        border-color: var(--g-parchment);
        color: var(--g-ink);
        margin: 0 2px;
      }
      .sdq-cv-tabbar .sdq-cv-badge { position: absolute; top: 2px; right: 8px; }
      .sdq-cv-tabbar .sdq-blueprint-history button:disabled { opacity: 0.45; }
      .sdq-session-header .sdq-problem-btn,
      .sdq-session-header .sdq-versions-btn { display: none; }
      .sdq-cv-menu [data-phone-only] { display: flex; }
      .sdq-cv-status-cost span { display: none; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-blueprint-link-hint { top: calc(var(--cv-top) + 8px); }
    }
  `;
  document.head.append(style);
}

const TAB_ICON: Record<CanvasTabId, Parameters<typeof uiIcon>[0]> = {
  incident: 'flame',
  component: 'grimoire',
  findings: 'eye',
  metrics: 'scales',
  mentor: 'sage',
  workload: 'hourglass',
  chaos: 'flame',
};

/** Tabs that only exist while something is going on (a drill, a selected node). */
const CONTEXT_TABS: ReadonlySet<CanvasTabId> = new Set(['incident', 'component']);

export function mountCanvasLayout(shell: HTMLElement, options: MountCanvasLayoutOptions): CanvasLayout {
  injectStyles();
  const isPhone =
    options.isPhone ?? (() => typeof window !== 'undefined' && window.innerWidth <= 900);
  const html = document.documentElement;

  /* ── right panel ─────────────────────────────────── */
  const panel = document.createElement('aside');
  panel.className = 'sdq-cv-panel';
  panel.setAttribute('data-testid', 'canvas-panel');
  panel.id = 'sdq-cv-panel';

  const head = document.createElement('div');
  head.className = 'sdq-cv-panel__head';
  const tablist = document.createElement('div');
  tablist.className = 'sdq-cv-panel__tabs';
  tablist.setAttribute('role', 'tablist');
  const contextRow = document.createElement('div');
  contextRow.className = 'sdq-cv-panel__tabrow sdq-cv-panel__tabrow--context';
  contextRow.setAttribute('role', 'presentation');
  contextRow.setAttribute('data-testid', 'canvas-tabs-context');
  const mainRow = document.createElement('div');
  mainRow.className = 'sdq-cv-panel__tabrow';
  mainRow.setAttribute('role', 'presentation');
  mainRow.setAttribute('data-testid', 'canvas-tabs-main');
  tablist.append(contextRow, mainRow);
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'sdq-cv-iconbtn';
  closeBtn.setAttribute('data-testid', 'canvas-panel-close');
  closeBtn.append(uiIcon('close'));
  head.append(tablist, closeBtn);

  const body = document.createElement('div');
  body.className = 'sdq-cv-panel__body';
  body.setAttribute('role', 'tabpanel');
  body.id = 'sdq-cv-panel-body';

  const rail = document.createElement('nav');
  rail.className = 'sdq-cv-rail';
  rail.setAttribute('data-testid', 'canvas-rail');

  panel.append(head, body, rail);

  const tabButtons = new Map<CanvasTabId, { tab: HTMLButtonElement; badge: HTMLElement; label: HTMLElement; railBtn: HTMLButtonElement; railLabel: HTMLElement }>();
  let selected: CanvasTabId | null = null;
  let panelOpen = true;
  let sheetOpen = false;
  let active = false;

  const scrim = document.createElement('div');
  scrim.className = 'sdq-cv-scrim';
  scrim.setAttribute('data-testid', 'canvas-sheet-scrim');

  const renderSelection = (): void => {
    for (const tab of options.tabs) {
      const isSel = tab.id === selected;
      const btns = tabButtons.get(tab.id);
      btns?.tab.setAttribute('aria-selected', String(isSel));
      btns?.tab.setAttribute('tabindex', isSel ? '0' : '-1');
      if (isSel) {
        tab.root.setAttribute('data-cv-active', '');
      } else {
        tab.root.removeAttribute('data-cv-active');
      }
    }
  };

  const selectTab = (id: CanvasTabId): void => {
    const tab = options.tabs.find((x) => x.id === id);
    if (!tab) return;
    selected = id;
    for (const other of options.tabs) {
      if (other.id !== id) other.close?.();
    }
    tab.open?.();
    renderSelection();
  };

  const setPanelOpen = (open: boolean): void => {
    panelOpen = open;
    html.classList.toggle(CANVAS_PANEL_CLOSED_CLASS, active && !open && !isPhone());
    closeBtn.setAttribute('aria-expanded', String(open));
    if (!open) {
      for (const tab of options.tabs) tab.close?.();
    } else if (selected) {
      selectTab(selected);
    }
  };

  const setSheet = (open: boolean): void => {
    sheetOpen = open;
    panel.dataset.sheetOpen = String(open);
    scrim.dataset.open = String(open);
    panelsBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      options.onClosePalette?.();
      if (selected) selectTab(selected);
      panel.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    }
  };

  for (const tab of options.tabs) {
    tab.root.setAttribute('data-cv-tab', tab.id);
    body.append(tab.root);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sdq-cv-tab';
    btn.setAttribute('role', 'tab');
    btn.setAttribute('data-testid', `canvas-tab-${tab.id}`);
    btn.dataset.tab = tab.id;
    btn.setAttribute('aria-controls', body.id);
    const label = document.createElement('span');
    const badge = document.createElement('span');
    badge.className = 'sdq-cv-badge';
    badge.hidden = true;
    btn.append(label, badge);
    btn.addEventListener('click', () => {
      if (!isPhone() && !panelOpen) setPanelOpen(true);
      selectTab(tab.id);
    });
    btn.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
      ev.preventDefault();
      const ids = options.tabs.map((x) => x.id).filter((id) => !tabButtons.get(id)?.tab.hidden);
      const i = ids.indexOf(tab.id);
      const next = ids[(i + (ev.key === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length]!;
      selectTab(next);
      tabButtons.get(next)?.tab.focus();
    });
    (CONTEXT_TABS.has(tab.id) ? contextRow : mainRow).append(btn);

    const railBtn = document.createElement('button');
    railBtn.type = 'button';
    railBtn.setAttribute('data-testid', `canvas-rail-${tab.id}`);
    const railLabel = document.createElement('span');
    railBtn.append(uiIcon(TAB_ICON[tab.id]), railLabel);
    railBtn.addEventListener('click', () => {
      setPanelOpen(true);
      selectTab(tab.id);
    });
    rail.append(railBtn);
    tabButtons.set(tab.id, { tab: btn, badge, label, railBtn, railLabel });
  }

  const syncContextRow = (): void => {
    contextRow.hidden = ![...contextRow.children].some((el) => !(el as HTMLElement).hidden);
  };
  syncContextRow();

  closeBtn.addEventListener('click', () => {
    if (isPhone()) setSheet(false);
    else setPanelOpen(false);
  });
  scrim.addEventListener('click', () => setSheet(false));

  /* ── simulation dock ─────────────────────────────── */
  const dock = document.createElement('div');
  dock.className = 'sdq-cv-dock';
  dock.setAttribute('data-testid', 'sim-dock');
  const capacity = document.createElement('p');
  capacity.className = 'sdq-cv-capacity';
  capacity.setAttribute('data-testid', 'canvas-capacity');
  capacity.setAttribute('aria-live', 'polite');
  dock.append(options.simControls, capacity);
  const zoomValue = document.createElement('span');
  zoomValue.className = 'sdq-cv-zoom-value';
  zoomValue.setAttribute('data-testid', 'canvas-zoom-value');
  if (options.zoomBar) {
    const zoomIn = options.zoomBar.querySelector('[data-testid="canvas-zoom-in"]');
    if (zoomIn) zoomIn.before(zoomValue);
    dock.append(options.zoomBar);
  }

  /* ── header: status, Problema, history, ⋯, Submeter ─ */
  const cost = document.createElement('span');
  cost.className = 'sdq-cv-status-cost';
  cost.setAttribute('data-testid', 'canvas-cost');
  const costLabel = document.createElement('span');
  const costValue = document.createElement('b');
  cost.append(uiIcon('coin'), costLabel, costValue);
  cost.hidden = true;
  options.header.statusSlot.prepend(cost);
  if (options.problemButton) options.header.toolsSlot.append(options.problemButton);

  const more = document.createElement('div');
  more.className = 'sdq-cv-more';
  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'sdq-cv-iconbtn';
  moreBtn.setAttribute('data-testid', 'canvas-more');
  moreBtn.setAttribute('aria-haspopup', 'true');
  moreBtn.setAttribute('aria-expanded', 'false');
  moreBtn.append(uiIcon('more'));
  const menu = document.createElement('div');
  menu.className = 'sdq-cv-menu';
  menu.setAttribute('data-testid', 'canvas-menu');
  menu.hidden = true;
  for (const item of options.menuItems) {
    if (item.phoneOnly) item.element.setAttribute('data-phone-only', '');
    menu.append(item.element);
  }
  more.append(moreBtn, menu);
  const setMenu = (open: boolean): void => {
    menu.hidden = !open;
    moreBtn.setAttribute('aria-expanded', String(open));
  };
  moreBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setMenu(menu.hidden);
  });
  const onDocClick = (ev: MouseEvent): void => {
    if (!menu.hidden && !more.contains(ev.target as Node)) setMenu(false);
  };
  document.addEventListener('click', onDocClick);
  options.header.trailingSlot.append(more);

  /* ── phone tab bar ───────────────────────────────── */
  const tabbar = document.createElement('nav');
  tabbar.className = 'sdq-cv-tabbar';
  tabbar.setAttribute('data-testid', 'canvas-tabbar');
  const componentsBtn = document.createElement('button');
  componentsBtn.type = 'button';
  componentsBtn.setAttribute('data-testid', 'tabbar-components');
  const componentsLabel = document.createElement('span');
  componentsBtn.append(uiIcon('grimoire'), componentsLabel);
  componentsBtn.addEventListener('click', () => {
    setSheet(false);
    options.onOpenPalette();
  });
  const panelsBtn = document.createElement('button');
  panelsBtn.type = 'button';
  panelsBtn.setAttribute('data-testid', 'tabbar-panels');
  panelsBtn.setAttribute('aria-controls', panel.id);
  const panelsLabel = document.createElement('span');
  const panelsBadge = document.createElement('span');
  panelsBadge.className = 'sdq-cv-badge';
  panelsBadge.hidden = true;
  panelsBtn.append(uiIcon('eye'), panelsLabel, panelsBadge);
  panelsBtn.addEventListener('click', () => setSheet(!sheetOpen));
  tabbar.append(componentsBtn, panelsBtn);
  if (options.tabs.length === 0) panelsBtn.hidden = true;

  /* ── hosting history + submit by layout ──────────── */
  const placeResponsive = (): void => {
    const phone = isPhone();
    if (options.historyBar) {
      const host = phone ? tabbar : options.header.toolsSlot;
      if (options.historyBar.parentElement !== host) {
        if (phone) panelsBtn.after(options.historyBar);
        else host.append(options.historyBar);
      }
      for (const btn of options.historyBar.querySelectorAll('button')) {
        const isUndo = btn.getAttribute('data-testid') === 'canvas-undo';
        if (phone && !btn.querySelector('svg')) btn.prepend(uiIcon(isUndo ? 'undo' : 'redo'));
        if (!phone) btn.querySelector('svg')?.remove();
      }
    }
    if (options.submit) {
      const host = phone ? tabbar : options.header.trailingSlot;
      if (options.submit.parentElement !== host) host.append(options.submit);
    }
    if (!phone) setSheet(false);
    html.classList.toggle(CANVAS_PANEL_CLOSED_CLASS, active && !panelOpen && !phone);
  };

  const applyLabels = (): void => {
    for (const tab of options.tabs) {
      const btns = tabButtons.get(tab.id);
      if (!btns) continue;
      btns.label.textContent = t(tab.labelKey);
      btns.railLabel.textContent = t(tab.labelKey);
    }
    tablist.setAttribute('aria-label', t('canvas.panels'));
    closeBtn.setAttribute('aria-label', t('canvas.panelClose'));
    closeBtn.title = t('canvas.panelClose');
    moreBtn.setAttribute('aria-label', t('canvas.more'));
    moreBtn.title = t('canvas.more');
    componentsLabel.textContent = t('palette.fab');
    panelsLabel.textContent = t('canvas.panels');
    costLabel.textContent = t('canvas.costMonth');
  };
  applyLabels();
  window.addEventListener(LOCALE_CHANGE_EVENT, applyLabels);
  window.addEventListener('resize', placeResponsive);

  shell.append(scrim, panel, dock, tabbar);
  if (options.tabs.length > 0) {
    selectTab(options.tabs[0]!.id);
  } else {
    panel.hidden = true;
  }

  const setActive = (next: boolean): void => {
    active = next;
    html.classList.toggle(CANVAS_LAYOUT_CLASS, next);
    html.classList.toggle(CANVAS_NO_PANEL_CLASS, next && options.tabs.length === 0);
    panel.hidden = !next || options.tabs.length === 0;
    dock.hidden = !next;
    tabbar.hidden = !next;
    if (!next) {
      setSheet(false);
      setMenu(false);
      html.classList.remove(CANVAS_PANEL_CLOSED_CLASS);
    } else {
      placeResponsive();
      if (!isPhone() && panelOpen && selected) selectTab(selected);
    }
  };

  return {
    panel,
    dock,
    tabbar,
    setActive,
    selectTab,
    getSelectedTab: () => selected,
    setPanelOpen,
    isPanelOpen: () => panelOpen,
    isSheetOpen: () => sheetOpen,
    closeSheet: () => setSheet(false),
    closeMenu() {
      if (menu.hidden) return false;
      setMenu(false);
      moreBtn.focus();
      return true;
    },
    setBadge(id, count) {
      const btns = tabButtons.get(id);
      if (btns) {
        btns.badge.hidden = count <= 0;
        btns.badge.textContent = String(count);
      }
      if (id === 'findings') {
        panelsBadge.hidden = count <= 0;
        panelsBadge.textContent = String(count);
      }
    },
    setTabHidden(id, hidden) {
      const btns = tabButtons.get(id);
      if (!btns) return;
      btns.tab.hidden = hidden;
      btns.railBtn.hidden = hidden;
      syncContextRow();
      if (hidden && selected === id) {
        const fallback = options.tabs.find((x) => x.id !== id && !tabButtons.get(x.id)?.tab.hidden);
        if (fallback) selectTab(fallback.id);
      }
    },
    flagPanels(on) {
      panelsBtn.dataset.flag = String(on);
      if (on && panelsBadge.hidden) {
        panelsBadge.hidden = false;
        panelsBadge.textContent = '!';
      } else if (!on && panelsBadge.textContent === '!') {
        panelsBadge.hidden = true;
      }
    },
    setCapacity(readout) {
      const locale = getLocale();
      const { text, over } = capacityText(readout, locale);
      if (capacity.textContent !== text) capacity.textContent = text;
      capacity.dataset.over = String(over);
    },
    setCost(monthlyUsd) {
      cost.hidden = monthlyUsd == null;
      if (monthlyUsd != null) {
        const locale = getLocale() === 'en' ? 'en-US' : 'pt-BR';
        costValue.textContent = `US$ ${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(monthlyUsd)}`;
      }
    },
    attachSubmit(el) {
      options.submit = el;
      placeResponsive();
    },
    destroy() {
      window.removeEventListener(LOCALE_CHANGE_EVENT, applyLabels);
      window.removeEventListener('resize', placeResponsive);
      document.removeEventListener('click', onDocClick);
      html.classList.remove(CANVAS_LAYOUT_CLASS, CANVAS_PANEL_CLOSED_CLASS, CANVAS_NO_PANEL_CLASS);
      scrim.remove();
      panel.remove();
      dock.remove();
      tabbar.remove();
      more.remove();
      cost.remove();
    },
  };
}

export function setZoomReadout(layout: CanvasLayout, zoom: number): void {
  const el = layout.dock.querySelector<HTMLElement>('[data-testid="canvas-zoom-value"]');
  if (el) el.textContent = `${Math.round(zoom * 100)}%`;
}
