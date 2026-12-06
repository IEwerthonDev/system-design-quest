import {
  diagnosisStreak,
  formatUsd,
  levelOf,
  questXpPreview,
  totalXp,
  getProblem,
  isArchivedProblemId,
  localizeProblem,
  SANDBOX_PROBLEM_ID,
  parseSeed,
  utcDay,
  type ArchitectureGraph,
  type ProgressState,
} from '@sdq/shared';
import type { DesignSessionRecord } from '@sdq/shared';
import { getLocale, setLocale, type Locale } from '../i18n/locale';
import { t } from '../i18n/t';
import type { GameMode } from '../test-hook';
import { loadNickname } from '../storage/nickname';
import { listSessions, type ListSessionsQuery, type SessionsApiOptions } from '../sessions/sessions-api';
import { DEFAULT_EDGE_FLAGS, loadEdgeFlags, type EdgeFlags } from '../config/edge-flags';
import { mountAuthUi, type AuthUi, type MountAuthUiOptions } from '../auth/auth-ui';
import { uiIcon } from '../theme/runes';
import { BRAND_NAME, brandLogo } from './brand-logo';
import { loadProgressState } from '../storage/progress';
import { loadVersions } from '../storage/versions';
import { isProgressSynced, syncProgress } from '../progress/progress-sync';
import { mountProfilePanel } from './profile-panel';
import { dailyDiagnosis, type DailyDiagnosis } from '../diagnosis/daily-diagnosis';
import { landingPath } from '../routing/routes';
import { ULTIMATUM_ENABLED } from '../landing/facts';
import { savedRunSummary, type RogueStart } from '../rogue/rogue-controller';
import { randomSeed } from '../rogue/rogue-start';
import {
  archiveRows,
  boardSummary,
  kindWithArticle,
  missionStations,
  type ArchiveRow,
  missionRef,
  type MissionRef,
  type StationView,
} from './mission-board-model';

export interface LibrarySelection {
  problemId: string;
  mode: GameMode;
  guided?: boolean;
  /** Free lab with a starter design and an incident drill already running (F4). */
  incident?: boolean;
  /** Free lab opened on this drawing (an archived mission's last version). */
  graph?: ArchitectureGraph;
  /** One-line notice shown over the lab when it opens. */
  notice?: string;
  /** Daily diagnosis to check in the lab (`graph` is its broken drawing). */
  diagnosis?: DailyDiagnosis;
  /** Ultimato (mode `rogue`): which run to open. */
  rogue?: RogueStart;
}

export interface LocalDraftSummary {
  problemId: string;
  mode: GameMode;
}

export interface ProblemLibraryCallbacks {
  onSelect: (selection: LibrarySelection) => void;
  onOpenSessions?: () => void;
  /** Local draft left by a reload or by leaving mid-challenge. */
  getLocalDraft?: () => LocalDraftSummary | null;
  onResumeDraft?: () => void;
  onDiscardDraft?: () => void;
  /** Resume latest in_progress session (same path as dashboard reopen). */
  onContinueSession?: (session: DesignSessionRecord) => void;
  listSessionsFn?: (query: ListSessionsQuery, options?: SessionsApiOptions) => Promise<DesignSessionRecord[]>;
  /** Return null/empty to hide continue shortcut without remote calls. */
  getNickname?: () => string | null;
  /** Preloaded Edge Config flags (tests / bootstrap). */
  edgeFlags?: EdgeFlags;
  /** Injectable Edge Config loader; defaults to loadEdgeFlags. */
  loadEdgeFlagsFn?: () => Promise<EdgeFlags>;
  /** Skip mounting auth UI (tests that only exercise library chrome). */
  skipAuthUi?: boolean;
  authUiOptions?: Omit<MountAuthUiOptions, 'storage' | 'onAuthChange'>;
  /** Clock for the daily diagnosis (tests). */
  now?: () => Date;
  /** VITE_ULTIMATUM_ENABLED by default; off shows "Em breve". */
  ultimatumEnabled?: boolean;
}

export interface ProblemLibraryPanel {
  root: HTMLElement;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgIcon(className: string, path: string, filled = false): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', path);
  p.setAttribute('fill', filled ? 'currentColor' : 'none');
  p.setAttribute('stroke', 'currentColor');
  p.setAttribute('stroke-width', '1.7');
  p.setAttribute('stroke-linejoin', 'round');
  svg.append(p);
  return svg;
}

const STAR_PATH = 'm12 3.2 2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6-4.5-4.2 6.1-.7Z';
const LOCK_PATH = 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3';

function injectLibraryStyles(root: HTMLElement): void {
  if (document.getElementById('sdq-library-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-library-styles';
  style.textContent = `
    .sdq-library {
      --lib-kind: var(--g-kind, #e3c27a);
      position: fixed; inset: 0; display: flex; flex-direction: column; background: var(--g-abyss);
      z-index: 20; overflow: hidden; font: 400 16px/1.5 var(--g-font-body); color: var(--g-bone);
    }
    .sdq-library__scroll {
      flex: 1; overflow-y: auto; overflow-x: hidden; -webkit-overflow-scrolling: touch;
      padding: max(16px, env(safe-area-inset-top)) max(24px, env(safe-area-inset-right)) calc(48px + env(safe-area-inset-bottom)) max(24px, env(safe-area-inset-left));
    }
    .sdq-library__inner { width: min(1200px, 100%); margin: 0 auto; display: grid; gap: 28px; }
    .sdq-library__header {
      display: flex; align-items: center; justify-content: space-between; gap: 12px 16px; flex-wrap: wrap;
      padding: 8px 0 16px; border-bottom: 1px solid var(--g-line-iron);
    }
    .sdq-library__brand { display: inline-flex; align-items: center; justify-content: center; min-height: var(--g-touch); min-width: var(--g-touch); color: var(--g-bone); text-decoration: none; }
    .sdq-library__brand img { display: block; height: 40px; width: auto; }
    .sdq-library__header-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .sdq-library__sessions { position: relative; }
    .sdq-library__sessions-icon { display: none; width: 20px; height: 20px; }
    .sdq-library__crest {
      display: inline-grid; grid-template-columns: 40px minmax(120px, 160px); grid-template-rows: auto auto auto; column-gap: 10px; align-items: center;
      min-height: var(--g-touch); padding: 2px 12px 2px 4px; background: none; border: 1px solid transparent; border-radius: var(--g-r-ctl);
      color: var(--g-bone); cursor: pointer; text-align: left; font: inherit;
    }
    .sdq-library__crest:hover { border-color: var(--g-line-iron); background: var(--g-stone); }
    .sdq-library__crest-hex { grid-row: 1 / span 3; width: 40px; height: 40px; display: grid; place-items: center; font: 600 16px var(--g-font-mono); color: var(--g-bone);
      clip-path: polygon(50% 0, 93% 25%, 93% 75%, 50% 100%, 7% 75%, 7% 25%); background: var(--g-unique); position: relative; }
    .sdq-library__crest-hex::before { content: ""; position: absolute; inset: 2px; clip-path: inherit; background: var(--g-abyss); z-index: 0; }
    .sdq-library__crest-hex span { position: relative; z-index: 1; }
    .sdq-library__crest-name { font: 700 14px var(--g-font-body); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sdq-library__crest-name i { font-style: normal; font-weight: 500; color: var(--g-unique); }
    .sdq-library__crest-bar { height: 5px; margin: 3px 0; border-radius: 3px; background: var(--g-stone-hi); overflow: hidden; }
    .sdq-library__crest-bar span { display: block; height: 100%; background: var(--g-arcane); }
    .sdq-library__crest-xp { font: 500 12px var(--g-font-mono); color: var(--g-ash); }
    .sdq-library__locale { display: inline-flex; border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); }
    .sdq-library__locale-btn {
      min-width: var(--g-touch); min-height: var(--g-touch); padding: 0 10px; border: 0; background: none;
      color: var(--g-ash); font: 600 13px var(--g-font-mono); cursor: pointer;
    }
    .sdq-library__locale-btn[aria-pressed="true"] { background: var(--g-arcane-night); color: var(--g-bone); }
    .sdq-library__titlebar { display: flex; align-items: baseline; gap: 4px 16px; flex-wrap: wrap; }
    .sdq-library__title { margin: 0; font: 700 40px/1.05 var(--g-font-display); }
    .sdq-library__count { font: 500 14px var(--g-font-mono); color: var(--g-ash); }
    .sdq-library__subtitle { margin: -16px 0 0; color: var(--g-ash); max-width: 64ch; }
    .sdq-library__resume { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .sdq-library__resume[hidden], .sdq-library__continue[hidden] { display: none; }
    .sdq-library__textlink {
      min-height: var(--g-touch); padding: 0 4px; background: none; border: 0; color: var(--g-arcane);
      font: 500 15px var(--g-font-body); text-decoration: underline; text-underline-offset: 3px; cursor: pointer;
    }
    .sdq-library__textlink:hover { color: var(--g-arcane-hi); }
    .sdq-library__kind { color: var(--lib-kind); font-weight: 700; }

    .sdq-library__trail { list-style: none; margin: 0; padding: 0; display: flex; gap: 16px; align-items: flex-start; }
    .sdq-library__station {
      position: relative; flex: 1 1 0; display: grid; gap: 8px; align-content: start; padding: 14px 16px; min-width: 0;
      background: var(--g-crypt); border: 1px solid var(--g-line-iron); border-radius: var(--g-r-panel);
    }
    .sdq-library__station + .sdq-library__station::before {
      content: ""; position: absolute; top: 28px; left: -17px; width: 16px; border-top: 1.6px dashed var(--g-line-rune);
    }
    .sdq-library__station[data-sealed="true"] + .sdq-library__station::before { border-top-style: solid; border-color: var(--g-ok); }
    .sdq-library__station[data-current="true"] { flex-grow: 2.2; padding: 20px; border-color: var(--g-line-rune); background: var(--g-stone); }
    .sdq-library__station[data-open="false"] { background: var(--g-abyss); border-style: dashed; border-color: var(--g-line-rune); }
    .sdq-library__tier { margin: 0; font: 600 12px/1.6 var(--g-font-mono); color: var(--g-dust); }
    .sdq-library__pip { width: 7px; height: 7px; margin: 0 8px 0 1px; transform: rotate(45deg); display: inline-block; vertical-align: 1px; background: var(--g-ok); }
    .sdq-library__tier .sdq-library__tag { margin-left: 8px; }
    .sdq-library__station[data-difficulty="medium"] .sdq-library__pip { background: var(--g-warn); }
    .sdq-library__station[data-difficulty="hard"] .sdq-library__pip { background: var(--g-hot); }
    .sdq-library__tag { display: inline-block; font: 600 12px/1.4 var(--g-font-body); color: var(--g-bone); border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); padding: 0 6px; }
    .sdq-library__name { margin: 0; display: grid; gap: 2px; font-weight: 400; min-width: 0; }
    .sdq-library__name .sdq-library__kind { font: 700 19px/1.15 var(--g-font-body); overflow-wrap: anywhere; }
    .sdq-library__station[data-current="true"] .sdq-library__name .sdq-library__kind { font-size: 26px; }
    .sdq-library__fantasy { font: 500 14px/1.25 var(--g-font-body); color: var(--g-ash); }
    .sdq-library__station[data-current="true"] .sdq-library__fantasy { font-size: 16px; }
    .sdq-library__teach { margin: 0; font-size: 14px; line-height: 1.35; color: var(--g-ash); }
    .sdq-library__foot { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; font-size: 13px; color: var(--g-dust); }
    .sdq-library__mono { font-family: var(--g-font-mono); font-variant-numeric: tabular-nums; }
    .sdq-library__xp { font: 600 13px var(--g-font-mono); color: var(--g-arcane-hi); white-space: nowrap; }
    .sdq-library__seal { display: inline-flex; gap: 4px; align-items: center; color: var(--g-ok); font: 600 13px var(--g-font-mono); }
    .sdq-library__seal svg, .sdq-library__budget svg { width: 16px; height: 16px; flex: none; }
    .sdq-library__budget { font: 600 13px var(--g-font-mono); color: var(--g-unique); display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
    .sdq-library__stars { display: inline-flex; gap: 2px; color: var(--g-unique); }
    .sdq-library__star { width: 15px; height: 15px; }
    .sdq-library__star--off { color: var(--g-line-rune); }
    .sdq-library__why { margin: 0; display: flex; gap: 6px; align-items: flex-start; font-size: 13px; color: var(--g-ash); }
    .sdq-library__why svg { width: 15px; height: 15px; flex: none; margin-top: 2px; color: var(--g-dust); }
    .sdq-library__why b { font-weight: 700; }
    .sdq-library__acts { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .sdq-library__station[data-current="true"] .sdq-library__acts .sdq-btn--primary { min-height: 52px; padding: 0 22px; font-size: 17px; }
    .sdq-library__action {
      min-height: var(--g-touch); min-width: var(--g-touch); padding: 0 10px; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      border: 1px solid var(--g-line-iron); background: none; color: var(--g-ash); border-radius: var(--g-r-ctl);
      font: 700 14px var(--g-font-body); cursor: pointer;
    }
    .sdq-library__action:hover:not(:disabled) { background: var(--g-stone); border-color: var(--g-line-rune); color: var(--g-bone); }
    .sdq-library__action:disabled { opacity: 0.45; cursor: not-allowed; }
    .sdq-library__action svg { width: 18px; height: 18px; }

    .sdq-library__modes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
    .sdq-library__modecard {
      display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 18px 20px;
      background: var(--g-crypt); border: 1px solid var(--g-line-rune); border-radius: var(--g-r-panel);
    }
    .sdq-library__modecard h2 { margin: 0; font: 700 24px/1.15 var(--g-font-display); display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
    .sdq-library__modecard h2 svg { width: 22px; height: 22px; color: var(--g-unique); }
    .sdq-library__modecard p { margin: 0; font-size: 15px; color: var(--g-ash); max-width: 52ch; }
    .sdq-library__modecard .sdq-library__modemeta { font-size: 14px; color: var(--g-dust); }
    .sdq-library__modecard > .sdq-library__acts { margin-top: auto; padding-top: 6px; }
    .sdq-library__modecard .sdq-library__modemeta .sdq-library__kind { font: 700 14px var(--g-font-body); }
    .sdq-library__modecard .sdq-library__acts .sdq-btn--primary { min-height: 52px; padding: 0 22px; font-size: 17px; }
    .sdq-library__modecard .sdq-library__acts .sdq-btn:disabled { opacity: 0.6; cursor: not-allowed; }
    .sdq-library__seedbox > summary, .sdq-library__modelink {
      list-style: none; cursor: pointer; display: inline-flex; align-items: center; min-height: var(--g-touch);
      color: var(--g-arcane); font: 500 15px var(--g-font-body); text-decoration: underline; text-underline-offset: 3px;
    }
    .sdq-library__modelink { align-self: flex-start; padding: 0; background: none; border: 0; }
    .sdq-library__seedbox > summary::-webkit-details-marker { display: none; }
    .sdq-library__seedbox[open] > summary { margin-bottom: 4px; }
    .sdq-library__side { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; padding-top: 20px; border-top: 1px solid var(--g-line-iron); }
    .sdq-library__mode { display: grid; gap: 8px; align-content: start; min-width: 0; }
    .sdq-library__mode h2 { margin: 0; font: 700 18px var(--g-font-body); display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .sdq-library__mode h2 svg { width: 18px; height: 18px; color: var(--g-ash); }
    .sdq-library__mode p { margin: 0; font-size: 15px; color: var(--g-ash); max-width: 46ch; }
    .sdq-library__mode .sdq-btn { justify-self: start; }
    .sdq-library__seed { display: grid; gap: 4px; }
    .sdq-library__seed label { font: 500 14px var(--g-font-body); color: var(--g-ash); }
    .sdq-library__seed-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .sdq-library__seed input { flex: 1 1 140px; min-width: 0; max-width: 220px; min-height: var(--g-touch); padding: 0 10px; background: var(--g-stone); color: var(--g-bone); border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); font: 500 15px var(--g-font-mono); }
    .sdq-library__seed input[aria-invalid="true"] { border-color: var(--g-hot); }
    .sdq-library__seed .sdq-library__seed-hint { font-size: 13px; color: var(--g-dust); }
    .sdq-library__seed .sdq-library__seed-error { font-size: 14px; color: var(--g-hot); }
    .sdq-library__today { display: grid; gap: 2px; padding: 10px 12px; background: var(--g-stone); border: 1px solid var(--g-line-iron); border-radius: var(--g-r-panel); }
    .sdq-library__today small { font: 500 12px var(--g-font-mono); color: var(--g-dust); }
    .sdq-library__today small .sdq-library__kind { font: 700 13px var(--g-font-body); }
    .sdq-library__mode .sdq-library__today p { color: var(--g-bone); max-width: none; }

    .sdq-library__archive { border-top: 1px solid var(--g-line-iron); }
    .sdq-library__archive > summary {
      list-style: none; cursor: pointer; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; padding: 12px 4px; min-height: var(--g-touch);
    }
    .sdq-library__archive > summary::-webkit-details-marker { display: none; }
    .sdq-library__archive > summary b { font: 700 17px var(--g-font-body); color: var(--g-bone); display: inline-flex; gap: 6px; align-items: center; }
    .sdq-library__archive > summary b svg { width: 14px; height: 14px; color: var(--g-dust); transition: transform 0.15s; }
    .sdq-library__archive[open] > summary b svg { transform: rotate(90deg); }
    .sdq-library__archive > summary span { font-size: 14px; color: var(--g-dust); }
    .sdq-library__archive-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 0 24px; }
    .sdq-library__archive-row {
      display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 12px; align-items: center; padding: 8px 4px; border-bottom: 1px solid var(--g-line-iron);
    }
    .sdq-library__archive-title { margin: 0; font: 700 15px/1.25 var(--g-font-body); color: var(--g-bone); min-width: 0; overflow-wrap: anywhere; }
    .sdq-library__archive-meta { margin: 0; font: 500 12px var(--g-font-mono); color: var(--g-dust); }
    .sdq-library__archive-acts { grid-column: 2; grid-row: 1 / span 2; display: flex; gap: 4px; }

    .sdq-library__dialog {
      position: fixed; inset: 0; z-index: 40; display: flex; align-items: center; justify-content: center;
      padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
      background: var(--sdq-bg-overlay);
    }
    .sdq-library__dialog[hidden] { display: none; }
    .sdq-library__dialog-card {
      width: min(560px, 100%); max-height: calc(100dvh - 32px); overflow-y: auto; display: grid; gap: 12px; padding: 20px 22px;
      background: var(--g-crypt); border: 1px solid var(--g-line-rune); border-radius: var(--g-r-panel);
    }
    .sdq-library__dialog-card h2 { margin: 0; font: 700 24px/1.15 var(--g-font-body); }
    .sdq-library__dialog-card p { margin: 0; color: var(--g-ash); }
    .sdq-library__dialog-note { padding: 10px 12px; border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); background: var(--g-stone); color: var(--g-bone) !important; font-size: 14px; }

    .sdq-library__footer { display: flex; gap: 24px; flex-wrap: wrap; padding-top: 16px; border-top: 1px solid var(--g-line-iron); }
    .sdq-library__footer a { color: var(--g-arcane); min-height: var(--g-touch); display: inline-flex; align-items: center; }
    .sdq-library__edge-banner {
      padding: 12px 16px; border-radius: var(--g-r-panel); border: 1px solid var(--g-warn); background: var(--g-stone); color: var(--g-bone);
    }
    .sdq-library__edge-banner--maintenance { border-color: var(--g-hot); background: var(--g-hot-night); }
    .sdq-library__edge-banner[hidden] { display: none; }

    @media (max-width: 1100px) {
      .sdq-library__trail { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .sdq-library__station[data-current="true"] { grid-column: span 2; }
      .sdq-library__station + .sdq-library__station::before { display: none; }
      .sdq-library__side { grid-template-columns: 1fr 1fr; }
    }
    @media (max-width: 760px) {
      .sdq-library__scroll { padding-left: max(16px, env(safe-area-inset-left)); padding-right: max(16px, env(safe-area-inset-right)); }
      .sdq-library__inner { gap: 24px; }
      .sdq-library__title { font-size: 32px; }
      .sdq-library__subtitle { margin-top: -12px; font-size: 15px; }
      .sdq-library__trail { grid-template-columns: minmax(0, 1fr); }
      .sdq-library__station[data-current="true"] { grid-column: auto; padding: 16px; }
      .sdq-library__station[data-current="true"] .sdq-library__name .sdq-library__kind { font-size: 22px; }
      .sdq-library__station[data-current="true"] .sdq-library__acts .sdq-btn--primary { flex: 1; }
      .sdq-library__side { grid-template-columns: minmax(0, 1fr); }
      .sdq-library__modes { grid-template-columns: minmax(0, 1fr); gap: 12px; }
      .sdq-library__modecard { padding: 16px; }
      .sdq-library__modecard .sdq-library__acts .sdq-btn--primary { flex: 1; }
      .sdq-library__archive-list { grid-template-columns: minmax(0, 1fr); }
    }
    @media (max-width: 600px) and (min-height: 501px) {
      .sdq-library__header { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; padding-bottom: 12px; }
      .sdq-library__header-actions { display: contents; }
      .sdq-library__locale { grid-column: 2; grid-row: 1; justify-self: end; }
      .sdq-library__crest { grid-column: 1 / -1; grid-row: 2; justify-self: start; }
      .sdq-library__sessions { grid-row: 3; grid-column: 1; justify-self: start; }
      .sdq-library__auth { grid-row: 3; grid-column: 2; justify-self: end; }
    }
    @media (orientation: landscape) and (max-height: 500px) {
      .sdq-library__scroll { padding-top: max(8px, env(safe-area-inset-top)); }
      .sdq-library__inner { gap: 16px; }
      .sdq-library__header { flex-wrap: nowrap; padding: 0 0 8px; }
      .sdq-library__header-actions { flex-wrap: nowrap; }
      .sdq-library__crest { grid-template-columns: 40px minmax(96px, 128px); }
      .sdq-library__sessions { width: var(--g-touch); padding: 0; }
      .sdq-library__sessions .sdq-library__sessions-icon { display: block; }
      .sdq-library__sessions-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
      .sdq-library__title { font-size: 30px; }
      .sdq-library__subtitle { margin-top: -10px; font-size: 14px; }
      .sdq-library__trail { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-flow: dense; gap: 12px 16px; }
      .sdq-library__station + .sdq-library__station::before { display: none; }
      .sdq-library__station[data-current="true"] { grid-column: 2; grid-row: 1 / span 2; padding: 16px; }
      .sdq-library__station[data-current="true"] .sdq-library__name .sdq-library__kind { font-size: 22px; }
      .sdq-library__side { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .sdq-library__modes { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
  `;
  root.append(style);
}

function difficultyKey(difficulty: string): string {
  return `difficulty.${difficulty}`;
}

/** Splits a "{kind}" template into text + a bold kind, so the real type always reads first and highlighted. */
function withKind(template: string, ref: MissionRef, locale: Locale): DocumentFragment {
  const frag = document.createDocumentFragment();
  const [before, after = ''] = template.split('{kind}');
  const phrase = kindWithArticle(ref, locale);
  const article = phrase.slice(0, phrase.length - ref.kind.length);
  frag.append(document.createTextNode(`${before ?? ''}${article}`));
  const b = document.createElement('b');
  b.className = 'sdq-library__kind';
  b.textContent = ref.kind;
  frag.append(b, document.createTextNode(after));
  return frag;
}

export function mountProblemLibrary(
  container: HTMLElement,
  callbacks: ProblemLibraryCallbacks,
  storage?: Storage,
): ProblemLibraryPanel {
  injectLibraryStyles(document.head);

  let currentLocale: Locale = getLocale(storage);
  const ultimatumEnabled = callbacks.ultimatumEnabled ?? ULTIMATUM_ENABLED;
  let edgeFlags: EdgeFlags = callbacks.edgeFlags ? { ...callbacks.edgeFlags } : { ...DEFAULT_EDGE_FLAGS };
  const tl = (key: string): string => t(key, currentLocale, storage);
  const fmt = (n: number): string => new Intl.NumberFormat(currentLocale === 'en' ? 'en-US' : 'pt-BR').format(n);
  const progress = (): ProgressState => loadProgressState(storage);

  const panel = document.createElement('div');
  panel.className = 'sdq-library';
  panel.setAttribute('data-testid', 'problem-library');

  const scroll = document.createElement('div');
  scroll.className = 'sdq-library__scroll';
  const inner = document.createElement('div');
  inner.className = 'sdq-library__inner';

  const header = document.createElement('header');
  header.className = 'sdq-library__header';
  const brand = document.createElement('a');
  brand.className = 'sdq-library__brand';
  brand.href = '/';
  brand.setAttribute('data-testid', 'library-brand');
  brand.append(brandLogo('sdq-library__logo'));

  const headerActions = document.createElement('div');
  headerActions.className = 'sdq-library__header-actions';

  const localeGroup = document.createElement('div');
  localeGroup.className = 'sdq-library__locale';
  localeGroup.setAttribute('role', 'group');
  localeGroup.setAttribute('aria-label', 'Language / Idioma');
  const localeButton = (locale: Locale, testId: string): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sdq-library__locale-btn';
    b.setAttribute('data-testid', testId);
    b.addEventListener('click', () => {
      setLocale(locale, storage);
      refreshLocale();
    });
    return b;
  };
  const localeEnButton = localeButton('en', 'locale-en');
  const localePtButton = localeButton('pt-BR', 'locale-pt-BR');
  localeGroup.append(localeEnButton, localePtButton);

  const sessionsButton = document.createElement('button');
  sessionsButton.type = 'button';
  sessionsButton.className = 'sdq-btn sdq-library__sessions';
  sessionsButton.setAttribute('data-testid', 'library-open-sessions');
  sessionsButton.addEventListener('click', () => callbacks.onOpenSessions?.());

  const authHost = document.createElement('div');
  authHost.className = 'sdq-library__auth';
  authHost.setAttribute('data-testid', 'library-auth');

  const crest = document.createElement('button');
  crest.type = 'button';
  crest.className = 'sdq-library__crest';
  crest.setAttribute('data-testid', 'library-crest');
  let accountNickname: string | null = null;
  const renderCrest = (): void => {
    let state: ProgressState;
    try {
      state = progress();
    } catch {
      crest.hidden = true;
      return;
    }
    const xp = totalXp(state);
    const level = levelOf(xp);
    const hex = document.createElement('span');
    hex.className = 'sdq-library__crest-hex';
    hex.setAttribute('aria-hidden', 'true');
    const hexNum = document.createElement('span');
    hexNum.textContent = String(level.level);
    hex.append(hexNum);
    const name = document.createElement('span');
    name.className = 'sdq-library__crest-name';
    const titleText = tl(`level.title.${level.title}`);
    const titleEl = document.createElement('i');
    titleEl.textContent = titleText;
    name.append(document.createTextNode(`${accountNickname ?? tl('sessions.guest')} · `), titleEl);
    const bar = document.createElement('span');
    bar.className = 'sdq-library__crest-bar';
    const fill = document.createElement('span');
    fill.style.width = `${Math.min(100, ((xp - level.floor) / Math.max(1, level.next - level.floor)) * 100)}%`;
    bar.append(fill);
    const nums = document.createElement('span');
    nums.className = 'sdq-library__crest-xp';
    nums.setAttribute('data-testid', 'library-crest-xp');
    nums.textContent = `${fmt(xp)} / ${fmt(level.next)} XP`;
    crest.replaceChildren(hex, name, bar, nums);
    crest.setAttribute('aria-label', tl('profile.open').replace('{level}', `${level.level} · ${titleText}`).replace('{xp}', fmt(xp)));
  };
  crest.addEventListener('click', () => {
    mountProfilePanel(progress(), { synced: isProgressSynced(), onClose: () => crest.focus() });
  });

  headerActions.append(crest, localeGroup, sessionsButton, authHost);
  header.append(brand, headerActions);

  let authUi: AuthUi | null = null;
  let lastContinueNickname: string | null = null;
  if (!callbacks.skipAuthUi) {
    authUi = mountAuthUi(authHost, {
      ...callbacks.authUiOptions,
      storage,
      onAuthChange: (me) => {
        accountNickname = me.authenticated && me.publicNickname ? me.publicNickname : null;
        renderCrest();
        if (me.authenticated && me.publicNickname && me.publicNickname !== lastContinueNickname) void resolveContinueSession();
        if (me.authenticated && me.publicNickname) {
          void syncProgress({ storage }).then((state) => {
            if (state) render();
          });
        }
      },
    });
  }
  void authUi;

  const titlebar = document.createElement('div');
  titlebar.className = 'sdq-library__titlebar';
  const title = document.createElement('h1');
  title.className = 'sdq-library__title';
  const totalCount = document.createElement('span');
  totalCount.className = 'sdq-library__count';
  totalCount.setAttribute('data-testid', 'library-total-progress');
  titlebar.append(title, totalCount);

  const subtitle = document.createElement('p');
  subtitle.className = 'sdq-library__subtitle';

  const edgeBanner = document.createElement('div');
  edgeBanner.className = 'sdq-library__edge-banner';
  edgeBanner.setAttribute('data-testid', 'library-edge-banner');
  edgeBanner.hidden = true;

  const continueBtn = document.createElement('button');
  continueBtn.type = 'button';
  continueBtn.className = 'sdq-btn sdq-library__continue';
  continueBtn.setAttribute('data-testid', 'continue-session');
  continueBtn.hidden = true;
  let continueSession: DesignSessionRecord | null = null;
  continueBtn.addEventListener('click', () => {
    if (continueSession) callbacks.onContinueSession?.(continueSession);
  });

  const draftRow = document.createElement('div');
  draftRow.className = 'sdq-library__resume';
  draftRow.setAttribute('data-testid', 'library-draft');
  draftRow.hidden = true;
  const resumeDraftBtn = document.createElement('button');
  resumeDraftBtn.type = 'button';
  resumeDraftBtn.className = 'sdq-btn sdq-library__continue';
  resumeDraftBtn.setAttribute('data-testid', 'resume-draft');
  resumeDraftBtn.addEventListener('click', () => callbacks.onResumeDraft?.());
  const discardDraftBtn = document.createElement('button');
  discardDraftBtn.type = 'button';
  discardDraftBtn.className = 'sdq-library__textlink';
  discardDraftBtn.setAttribute('data-testid', 'discard-draft');
  discardDraftBtn.addEventListener('click', () => {
    callbacks.onDiscardDraft?.();
    draftRow.hidden = true;
  });
  draftRow.append(resumeDraftBtn, discardDraftBtn, continueBtn);

  const trail = document.createElement('ol');
  trail.className = 'sdq-library__trail';
  trail.setAttribute('data-testid', 'library-trail');

  const side = document.createElement('section');
  side.className = 'sdq-library__side';
  side.setAttribute('data-testid', 'library-side');

  const diagnosisBox = document.createElement('div');
  diagnosisBox.className = 'sdq-library__mode sdq-library__mode--daily';
  diagnosisBox.setAttribute('data-testid', 'library-diagnosis');
  side.append(diagnosisBox);

  const modes = document.createElement('section');
  modes.className = 'sdq-library__modes';
  modes.setAttribute('data-testid', 'library-modes');
  const missionsBox = document.createElement('article');
  missionsBox.className = 'sdq-library__modecard';
  missionsBox.setAttribute('data-testid', 'library-mode-missions');
  const ultimatumBox = document.createElement('article');
  ultimatumBox.className = 'sdq-library__modecard';
  ultimatumBox.setAttribute('data-testid', 'library-ultimatum');
  modes.append(missionsBox, ultimatumBox);

  const sandboxHero = document.createElement('div');
  sandboxHero.className = 'sdq-library__mode';
  sandboxHero.setAttribute('data-testid', 'library-sandbox');
  const sandboxTitle = document.createElement('h2');
  const sandboxBlurb = document.createElement('p');
  sandboxBlurb.setAttribute('data-testid', 'library-sandbox-blurb');
  const sandboxBtn = document.createElement('button');
  sandboxBtn.type = 'button';
  sandboxBtn.className = 'sdq-btn';
  sandboxBtn.setAttribute('data-testid', 'library-sandbox-cta');
  sandboxBtn.addEventListener('click', () => select({ problemId: SANDBOX_PROBLEM_ID, mode: 'sandbox' }));
  const incidentBtn = document.createElement('button');
  incidentBtn.type = 'button';
  incidentBtn.className = 'sdq-btn';
  incidentBtn.setAttribute('data-testid', 'library-incident-cta');
  incidentBtn.append(uiIcon('flame'), document.createTextNode(''));
  incidentBtn.addEventListener('click', () => select({ problemId: SANDBOX_PROBLEM_ID, mode: 'sandbox', incident: true }));
  const labActions = document.createElement('div');
  labActions.className = 'sdq-library__acts';
  labActions.append(sandboxBtn, incidentBtn);
  sandboxHero.append(sandboxTitle, sandboxBlurb, labActions);
  side.append(sandboxHero);

  const archive = document.createElement('details');
  archive.className = 'sdq-library__archive';
  archive.setAttribute('data-testid', 'library-archive');
  const archiveSummary = document.createElement('summary');
  archiveSummary.setAttribute('data-testid', 'library-archive-toggle');
  const archiveList = document.createElement('ul');
  archiveList.className = 'sdq-library__archive-list';
  archive.append(archiveSummary, archiveList);

  const dialog = document.createElement('div');
  dialog.className = 'sdq-library__dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('data-testid', 'archive-dialog');
  dialog.hidden = true;
  let dialogReturn: HTMLElement | null = null;
  const closeDialog = (): void => {
    if (dialog.hidden) return;
    dialog.hidden = true;
    dialog.replaceChildren();
    dialogReturn?.focus();
    dialogReturn = null;
  };
  dialog.addEventListener('click', (ev) => {
    if (ev.target === dialog) closeDialog();
  });
  dialog.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      closeDialog();
    }
  });

  const footer = document.createElement('footer');
  footer.className = 'sdq-library__footer';
  const introLink = document.createElement('a');
  introLink.href = '/';
  introLink.setAttribute('data-testid', 'library-intro-link');
  const repoLink = document.createElement('a');
  repoLink.href = 'https://github.com/IEwerthonDev/system-design-quest';
  repoLink.rel = 'noopener';
  repoLink.target = '_blank';
  footer.append(introLink, repoLink);

  inner.append(header, titlebar, subtitle, edgeBanner, draftRow, modes, trail, side, archive, footer);
  scroll.append(inner);
  panel.append(scroll, dialog);
  container.append(panel);

  function select(selection: LibrarySelection): void {
    if (edgeFlags.maintenance) {
      syncEdgeBanner();
      return;
    }
    callbacks.onSelect(selection);
  }

  const actionButton = (testId: string, label: string, onClick: () => void, opts: { icon?: SVGSVGElement; primary?: boolean; aria?: string; plain?: boolean } = {}): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = opts.plain ? 'sdq-library__action' : `sdq-btn${opts.primary ? ' sdq-btn--primary' : ''}`;
    b.setAttribute('data-testid', testId);
    if (opts.icon) b.append(opts.icon);
    if (label) b.append(document.createTextNode(label));
    if (opts.aria) {
      b.setAttribute('aria-label', opts.aria);
      b.title = opts.aria;
    }
    b.disabled = edgeFlags.maintenance;
    b.addEventListener('click', onClick);
    return b;
  };

  const starsEl = (s: StationView): HTMLElement => {
    const wrap = document.createElement('span');
    wrap.className = 'sdq-library__stars';
    wrap.setAttribute('role', 'img');
    wrap.setAttribute('data-testid', `problem-stars-${s.id}`);
    wrap.setAttribute('data-earned', String(s.starsEarned));
    wrap.setAttribute('aria-label', tl('board.stars').replace('{n}', String(s.starsEarned)).replace('{m}', String(s.starsTotal)));
    for (let i = 0; i < s.starsTotal; i++) {
      const on = i < s.starsEarned;
      wrap.append(svgIcon(`sdq-library__star${on ? '' : ' sdq-library__star--off'}`, STAR_PATH, on));
    }
    return wrap;
  };

  const whyLine = (testId: string, template: string, ref: MissionRef): HTMLElement => {
    const p = document.createElement('p');
    p.className = 'sdq-library__why';
    p.setAttribute('data-testid', testId);
    const text = document.createElement('span');
    text.append(withKind(template, ref, currentLocale));
    p.append(svgIcon('', LOCK_PATH), text);
    return p;
  };

  const renderStation = (s: StationView, firstVisit: boolean): HTMLElement => {
    const li = document.createElement('li');
    li.className = 'sdq-library__station';
    li.setAttribute('data-testid', `problem-card-${s.id}`);
    li.dataset.open = String(s.open);
    li.dataset.sealed = String(s.sealed);
    li.dataset.current = String(s.current);
    li.dataset.difficulty = s.difficulty;
    if (s.current) li.setAttribute('aria-current', 'step');

    const tier = document.createElement('p');
    tier.className = 'sdq-library__tier';
    const pip = document.createElement('span');
    pip.className = 'sdq-library__pip';
    pip.setAttribute('aria-hidden', 'true');
    const tierParts = [s.tier, tl(difficultyKey(s.difficulty))];
    if (s.problem.isTutorial) tierParts.push(tl('board.tier.tutorial'));
    if (s.current) tierParts.push(tl('board.tier.next'));
    else if (s.sealed) tierParts.push(tl('board.tier.sealed'));
    tier.append(pip, document.createTextNode(tierParts.join(' · ')));
    if (edgeFlags.newProblemIds.includes(s.id)) {
      const neu = document.createElement('span');
      neu.className = 'sdq-library__tag';
      neu.setAttribute('data-testid', `library-new-badge-${s.id}`);
      neu.textContent = tl('library.badge.new');
      tier.append(neu);
    }

    const name = document.createElement('h2');
    name.className = 'sdq-library__name';
    const kind = document.createElement('span');
    kind.className = 'sdq-library__kind';
    kind.setAttribute('data-testid', `problem-kind-${s.id}`);
    kind.textContent = s.kind;
    const fantasy = document.createElement('span');
    fantasy.className = 'sdq-library__fantasy';
    fantasy.setAttribute('data-testid', `problem-title-${s.id}`);
    fantasy.textContent = s.name;
    name.append(kind, fantasy);

    const teach = document.createElement('p');
    teach.className = 'sdq-library__teach';
    teach.textContent = s.current ? s.problem.description : s.teaches;

    li.append(tier, name, teach);

    if (!s.open) {
      if (s.requires) li.append(whyLine(`problem-lock-${s.id}`, tl('board.lock'), s.requires));
      return li;
    }

    const foot = document.createElement('div');
    foot.className = 'sdq-library__foot';
    if (s.sealed && s.bestScore !== null) {
      const seal = document.createElement('span');
      seal.className = 'sdq-library__seal';
      seal.setAttribute('data-testid', `problem-seal-${s.id}`);
      const sr = document.createElement('span');
      sr.className = 'sr-only';
      sr.textContent = tl('board.seal').replace('{score}', String(s.bestScore));
      const visible = document.createElement('span');
      visible.setAttribute('aria-hidden', 'true');
      visible.textContent = String(s.bestScore);
      seal.append(uiIcon('seal'), visible, sr);
      foot.append(seal);
    }
    foot.append(starsEl(s));
    const mins = document.createElement('span');
    mins.className = 'sdq-library__mono';
    mins.textContent = `~${s.problem.estimatedMinutes.study} min`;
    const xp = document.createElement('span');
    xp.className = 'sdq-library__xp';
    xp.setAttribute('data-testid', `problem-xp-${s.id}`);
    xp.textContent = `+${questXpPreview(s.problem)} XP`;
    foot.append(mins, xp);
    if (s.problem.costBudget) {
      const budget = document.createElement('span');
      budget.className = 'sdq-library__budget';
      budget.setAttribute('data-testid', `problem-budget-${s.id}`);
      const cap = formatUsd(s.problem.costBudget.monthlyUsd, currentLocale);
      const label = tl('library.budget.cap').replace('{usd}', cap);
      budget.title = label;
      const sr = document.createElement('span');
      sr.className = 'sr-only';
      sr.textContent = label;
      const visible = document.createElement('span');
      visible.setAttribute('aria-hidden', 'true');
      visible.textContent = cap;
      budget.append(uiIcon('coin'), visible, sr);
      foot.append(budget);
    }
    li.append(foot);

    const acts = document.createElement('div');
    acts.className = 'sdq-library__acts';
    const guidedFirst = s.problem.isTutorial === true && firstVisit;
    const compact = !s.current;
    if (s.problem.isTutorial) {
      acts.append(
        actionButton(`problem-tutorial-${s.id}`, compact ? tl('board.tier.tutorial') : tl('board.action.tutorial'), () => select({ problemId: s.id, mode: 'study', guided: true }), {
          primary: guidedFirst,
          plain: compact,
          aria: tl('library.action.tutorial'),
        }),
      );
    }
    acts.append(
      actionButton(`problem-study-${s.id}`, guidedFirst ? tl('board.action.studyFree') : tl('library.action.study'), () => select({ problemId: s.id, mode: 'study' }), {
        primary: s.current && !guidedFirst,
        aria: `${tl('library.action.study')} · ${s.kind}`,
      }),
    );
    const interviewLabel = compact ? tl('interview.actionAria').replace('{title}', s.kind) : `${tl('interview.action')} · ${s.kind}`;
    acts.append(
      actionButton(`problem-interview-${s.id}`, compact ? '' : tl('interview.action'), () => select({ problemId: s.id, mode: 'interview' }), {
        icon: uiIcon('hourglass'),
        plain: compact,
        aria: interviewLabel,
      }),
    );
    li.append(acts);

    if (s.current && s.unlocks) {
      const template = s.tier === 'F1' ? tl('board.unlocks.diagnosis') : tl('board.unlocks');
      li.append(whyLine(`problem-unlocks-${s.id}`, template, s.unlocks));
    }
    return li;
  };

  const openArchiveDialog = (row: ArchiveRow, opener: HTMLElement): void => {
    dialogReturn = opener;
    const card = document.createElement('div');
    card.className = 'sdq-library__dialog-card';
    const h = document.createElement('h2');
    h.id = 'sdq-archive-dialog-title';
    h.textContent = row.title;
    dialog.setAttribute('aria-labelledby', h.id);
    const meta = document.createElement('p');
    meta.className = 'sdq-library__archive-meta';
    meta.textContent = `${tl(difficultyKey(row.difficulty))} · ${archiveRecord(row)}`;
    const note = document.createElement('p');
    note.className = 'sdq-library__dialog-note';
    note.setAttribute('data-testid', 'archive-dialog-readonly');
    note.textContent = tl('board.archive.readonly');
    const desc = document.createElement('p');
    desc.setAttribute('data-testid', 'archive-dialog-description');
    desc.textContent = row.description;
    const acts = document.createElement('div');
    acts.className = 'sdq-library__acts';
    const lab = actionButton('archive-dialog-lab', tl('board.archive.lab'), () => {
      closeDialog();
      openArchiveInLab(row);
    }, { primary: true });
    const close = actionButton('archive-dialog-close', tl('board.archive.close'), closeDialog);
    close.disabled = false;
    acts.append(lab, close);
    card.append(h, meta, note, desc, acts);
    dialog.replaceChildren(card);
    dialog.hidden = false;
    close.focus();
  };

  const openArchiveInLab = (row: ArchiveRow): void => {
    const last = loadVersions(row.id, storage).slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    select({
      problemId: SANDBOX_PROBLEM_ID,
      mode: 'sandbox',
      ...(last ? { graph: last.graph } : {}),
      notice: tl('board.archive.labNotice'),
    });
  };

  const archiveRecord = (row: ArchiveRow): string =>
    row.bestScore === null
      ? tl('board.archive.none')
      : tl('board.archive.record').replace('{score}', String(row.bestScore)).replace('{xp}', fmt(row.bestXp));

  const renderArchive = (state: ProgressState): void => {
    const rows = archiveRows(state, currentLocale);
    const b = document.createElement('b');
    b.append(svgIcon('', 'm9 6 6 6-6 6'), document.createTextNode(tl('board.archive.title')));
    const blurb = document.createElement('span');
    blurb.textContent = tl('board.archive.blurb').replace('{n}', String(rows.length));
    archiveSummary.replaceChildren(b, blurb);
    archiveList.replaceChildren(
      ...rows.map((row) => {
        const li = document.createElement('li');
        li.className = 'sdq-library__archive-row';
        li.setAttribute('data-testid', `archive-row-${row.id}`);
        const h = document.createElement('h3');
        h.className = 'sdq-library__archive-title';
        h.textContent = row.title;
        const meta = document.createElement('p');
        meta.className = 'sdq-library__archive-meta';
        meta.setAttribute('data-testid', `archive-record-${row.id}`);
        meta.textContent = `${tl(difficultyKey(row.difficulty))} · ${archiveRecord(row)}`;
        const acts = document.createElement('div');
        acts.className = 'sdq-library__archive-acts';
        const read = actionButton(`archive-read-${row.id}`, tl('board.archive.read'), () => openArchiveDialog(row, read), {
          plain: true,
          aria: tl('board.archive.readOf').replace('{title}', row.title),
        });
        read.disabled = false;
        const lab = actionButton(`archive-lab-${row.id}`, '', () => openArchiveInLab(row), {
          plain: true,
          icon: uiIcon('grimoire'),
          aria: tl('board.archive.labOf').replace('{title}', row.title),
        });
        acts.append(read, lab);
        li.append(h, meta, acts);
        return li;
      }),
    );
  };

  const renderDiagnosis = (state: ProgressState): void => {
    const today = dailyDiagnosis(state, callbacks.now?.() ?? new Date());
    const h = document.createElement('h2');
    h.append(svgIcon('', 'M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13ZM15.5 15.5 21 21'), document.createTextNode(tl('board.diagnosis.title')));
    diagnosisBox.dataset.open = String(today.open);
    if (!today.open) {
      diagnosisBox.replaceChildren(h, whyLine('library-diagnosis-lock', tl('board.lock'), missionRef('url-shortener', currentLocale)));
      return;
    }
    const ref = missionRef(today.missionId, currentLocale);
    const box = document.createElement('div');
    box.className = 'sdq-library__today';
    box.setAttribute('data-testid', 'library-diagnosis-today');
    box.dataset.mission = today.missionId;
    const small = document.createElement('small');
    const date = new Intl.DateTimeFormat(currentLocale === 'en' ? 'en-US' : 'pt-BR', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${today.date}T12:00:00Z`));
    const tpl = tl('board.diagnosis.today').replace('{date}', date);
    const [before, after = ''] = tpl.split('{kind}');
    const b = document.createElement('b');
    b.className = 'sdq-library__kind';
    b.textContent = ref.kind;
    small.append(document.createTextNode(before ?? ''), b, document.createTextNode(after));
    const p = document.createElement('p');
    p.textContent = tl('board.diagnosis.prompt');
    box.append(small, p);
    const streak = diagnosisStreak(state, today.date);
    if (streak > 0) {
      const record = document.createElement('p');
      record.className = 'sdq-library__archive-meta';
      record.setAttribute('data-testid', 'library-diagnosis-streak');
      const done = state.diagnosis?.includes(today.date) ? `${tl('board.diagnosis.done')} ` : '';
      record.textContent = `${done}${tl('board.diagnosis.streak').replace('{n}', String(streak))}`;
      box.append(record);
    }
    const cta = actionButton('library-diagnosis-cta', tl('board.diagnosis.cta'), () =>
      select({
        problemId: SANDBOX_PROBLEM_ID,
        mode: 'sandbox',
        graph: today.graph,
        diagnosis: today,
        notice: tl('board.diagnosis.notice').replace('{kind}', ref.kind),
      }),
    );
    diagnosisBox.replaceChildren(h, box, cta);
  };

  const showTrail = (): void => {
    trail.scrollIntoView?.({ block: 'start' });
    trail.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  };

  const renderMissionsMode = (stations: readonly StationView[], firstVisit: boolean): void => {
    const h = document.createElement('h2');
    h.append(uiIcon('seal'), document.createTextNode(tl('modes.missions.title')));
    const blurb = document.createElement('p');
    blurb.textContent = tl('modes.missions.blurb');
    const current = stations.find((s) => s.current) ?? null;
    const meta = document.createElement('p');
    meta.className = 'sdq-library__modemeta';
    meta.setAttribute('data-testid', 'library-mode-missions-next');
    if (current) {
      const tpl = tl('modes.missions.next');
      const [before, after = ''] = tpl.split('{kind}');
      const b = document.createElement('b');
      b.className = 'sdq-library__kind';
      b.textContent = current.kind;
      meta.append(document.createTextNode(before ?? ''), b, document.createTextNode(after));
    } else {
      meta.textContent = tl('modes.missions.done');
    }
    const acts = document.createElement('div');
    acts.className = 'sdq-library__acts';
    let cta: HTMLButtonElement;
    if (current?.problem.isTutorial && firstVisit) {
      cta = actionButton('library-mode-missions-cta', tl('modes.missions.tutorial'), () => select({ problemId: current.id, mode: 'study', guided: true }), { primary: true });
    } else if (current) {
      cta = actionButton('library-mode-missions-cta', tl('modes.missions.play'), () => select({ problemId: current.id, mode: 'study' }), {
        primary: true,
        aria: tl('modes.missions.playAria').replace('{kind}', current.kind),
      });
    } else {
      cta = actionButton('library-mode-missions-cta', tl('modes.missions.review'), showTrail, { primary: true });
    }
    acts.append(cta);
    const parts: HTMLElement[] = [h, blurb, meta, acts];
    if (current) {
      const all = document.createElement('button');
      all.type = 'button';
      all.className = 'sdq-library__modelink';
      all.setAttribute('data-testid', 'library-mode-missions-all');
      all.textContent = tl('modes.missions.review');
      all.addEventListener('click', showTrail);
      parts.push(all);
    }
    missionsBox.replaceChildren(...parts);
  };

  const renderUltimatum = (): void => {
    ultimatumBox.dataset.status = ultimatumEnabled ? 'open' : 'soon';
    const h = document.createElement('h2');
    h.append(uiIcon('flame'), document.createTextNode(tl('board.ult.title')));
    const tag = document.createElement('span');
    tag.className = 'sdq-library__tag';
    tag.setAttribute('data-testid', ultimatumEnabled ? 'library-ultimatum-new' : 'library-ultimatum-soon');
    tag.textContent = ultimatumEnabled ? tl('rogue.board.newTag') : tl('board.ult.soon');
    h.append(tag);
    const blurb = document.createElement('p');
    blurb.textContent = tl('board.ult.blurb');
    const meta = document.createElement('p');
    meta.className = 'sdq-library__modemeta';
    meta.textContent = tl('modes.ult.meta');
    const acts = document.createElement('div');
    acts.className = 'sdq-library__acts';
    if (!ultimatumEnabled) {
      const soon = actionButton('library-ultimatum-soon-cta', tl('board.ult.soon'), () => undefined, { primary: true });
      soon.disabled = true;
      acts.append(soon);
      ultimatumBox.replaceChildren(h, blurb, meta, acts);
      return;
    }
    const openRun = (start: RogueStart): void => select({ problemId: SANDBOX_PROBLEM_ID, mode: 'rogue', rogue: start });
    const saved = savedRunSummary(storage);
    if (saved && !saved.ended) {
      acts.append(
        actionButton('library-ultimatum-resume', tl('rogue.board.resume').replace('{n}', String(saved.round)), () => openRun({ kind: 'resume' }), { primary: true }),
      );
    }
    const today = utcDay((callbacks.now ?? (() => new Date()))());
    acts.append(actionButton('library-ultimatum-daily', tl('rogue.board.daily'), () => openRun({ kind: 'daily', date: today }), { primary: !saved || saved.ended }));
    const seedBox = document.createElement('details');
    seedBox.className = 'sdq-library__seedbox';
    const seedSummary = document.createElement('summary');
    seedSummary.setAttribute('data-testid', 'library-ultimatum-seed-toggle');
    seedSummary.textContent = tl('modes.ult.seed');
    const form = document.createElement('form');
    form.className = 'sdq-library__seed';
    form.setAttribute('data-testid', 'library-ultimatum-seed-form');
    form.noValidate = true;
    const label = document.createElement('label');
    const fieldId = 'sdq-library-ult-seed';
    label.htmlFor = fieldId;
    label.textContent = tl('rogue.board.seedLabel');
    const row = document.createElement('div');
    row.className = 'sdq-library__seed-row';
    const input = document.createElement('input');
    input.id = fieldId;
    input.type = 'text';
    input.inputMode = 'numeric';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('data-testid', 'library-ultimatum-seed');
    const hint = document.createElement('p');
    hint.id = `${fieldId}-hint`;
    hint.className = 'sdq-library__seed-hint';
    hint.textContent = tl('rogue.board.seedHint');
    const error = document.createElement('p');
    error.id = `${fieldId}-error`;
    error.className = 'sdq-library__seed-error';
    error.setAttribute('data-testid', 'library-ultimatum-seed-error');
    error.setAttribute('role', 'alert');
    error.hidden = true;
    input.setAttribute('aria-describedby', hint.id);
    const free = actionButton('library-ultimatum-free', tl('rogue.board.free'), () => undefined);
    free.type = 'submit';
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const raw = input.value.trim();
      const seed = raw === '' ? randomSeed() : parseSeed(raw);
      if (seed === null) {
        error.textContent = tl('rogue.board.seedInvalid');
        error.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', `${hint.id} ${error.id}`);
        input.focus();
        return;
      }
      openRun({ kind: 'free', seed });
    });
    row.append(input, free);
    form.append(label, row, hint, error);
    seedBox.append(seedSummary, form);
    ultimatumBox.replaceChildren(h, blurb, meta, acts, seedBox);
  };

  const renderDraft = (): void => {
    const draft = callbacks.getLocalDraft?.() ?? null;
    const problem = draft ? getProblem(draft.problemId) : undefined;
    if (!draft || !problem || !callbacks.onResumeDraft) {
      resumeDraftBtn.hidden = true;
      discardDraftBtn.hidden = true;
    } else {
      resumeDraftBtn.hidden = false;
      discardDraftBtn.hidden = false;
      const archived = isArchivedProblemId(draft.problemId) ? ` · ${tl('board.archive.title')}` : '';
      resumeDraftBtn.textContent = `${tl('continue.cta')} · ${localizeProblem(problem, currentLocale).title}${archived}`;
      discardDraftBtn.textContent = tl('draft.discard');
    }
    draftRow.hidden = resumeDraftBtn.hidden && continueBtn.hidden;
  };

  const syncEdgeBanner = (): void => {
    const text = edgeFlags.maintenance ? edgeFlags.bannerText.trim() || tl('library.maintenance') : edgeFlags.bannerText.trim();
    edgeBanner.hidden = !text;
    edgeBanner.textContent = text;
    edgeBanner.classList.toggle('sdq-library__edge-banner--maintenance', edgeFlags.maintenance);
  };

  const render = (): void => {
    let state: ProgressState;
    try {
      state = progress();
    } catch {
      return;
    }
    const stations = missionStations(state, currentLocale);
    const summary = boardSummary(stations);
    const firstVisit = Object.keys(state.quests).length === 0;
    trail.setAttribute('aria-label', tl('board.trail.label'));
    trail.replaceChildren(...stations.map((s) => renderStation(s, firstVisit)));
    totalCount.textContent = tl('board.summary')
      .replace('{sealed}', String(summary.sealed))
      .replace('{total}', String(summary.total))
      .replace('{stars}', String(summary.stars))
      .replace('{starsTotal}', String(summary.starsTotal));
    renderArchive(state);
    renderDiagnosis(state);
    renderMissionsMode(stations, firstVisit);
    renderUltimatum();
    sandboxBtn.disabled = edgeFlags.maintenance;
    incidentBtn.disabled = edgeFlags.maintenance;
  };

  const renderChrome = (): void => {
    title.textContent = tl('library.title');
    subtitle.textContent = tl('board.lede');
    const sessionsLabel = document.createElement('span');
    sessionsLabel.className = 'sdq-library__sessions-label';
    sessionsLabel.textContent = tl('library.sessions');
    sessionsButton.replaceChildren(uiIcon('scroll', 'sdq-library__sessions-icon'), sessionsLabel);
    sessionsButton.title = tl('library.sessions');
    continueBtn.textContent = tl('continue.cta');
    side.setAttribute('aria-label', tl('board.side.label'));
    modes.setAttribute('aria-label', tl('modes.label'));
    sandboxTitle.replaceChildren(uiIcon('grimoire'), document.createTextNode(tl('library.sandbox.title')));
    sandboxBlurb.textContent = tl('library.sandbox.blurb');
    sandboxBtn.textContent = tl('library.action.sandbox');
    incidentBtn.lastChild!.textContent = tl('incident.start');
    introLink.textContent = tl('library.introLink');
    brand.href = landingPath(currentLocale);
    introLink.href = landingPath(currentLocale);
    repoLink.textContent = tl('library.repoLink');
    brand.setAttribute('aria-label', `${BRAND_NAME} · ${tl('library.introLink')}`);
    localeEnButton.textContent = tl('library.locale.en');
    localePtButton.textContent = tl('library.locale.ptBR');
    localeEnButton.setAttribute('aria-pressed', String(currentLocale === 'en'));
    localePtButton.setAttribute('aria-pressed', String(currentLocale === 'pt-BR'));
    renderDraft();
    renderCrest();
  };

  const refreshLocale = (): void => {
    currentLocale = getLocale(storage);
    renderChrome();
    syncEdgeBanner();
    render();
  };

  refreshLocale();

  const applyEdgeFlags = (flags: EdgeFlags): void => {
    edgeFlags = { ...flags };
    syncEdgeBanner();
    render();
  };

  if (!callbacks.edgeFlags) {
    const loader = callbacks.loadEdgeFlagsFn ?? (() => loadEdgeFlags());
    void loader()
      .then(applyEdgeFlags)
      .catch(() => applyEdgeFlags({ ...DEFAULT_EDGE_FLAGS }));
  }

  async function resolveContinueSession(): Promise<void> {
    continueSession = null;
    continueBtn.hidden = true;
    renderDraft();
    const nickname = callbacks.getNickname?.() ?? loadNickname(storage);
    lastContinueNickname = nickname;
    if (!nickname || nickname.trim() === '') return;
    const listFn = callbacks.listSessionsFn ?? listSessions;
    try {
      const sessions = await listFn({ nickname, status: 'in_progress' }, { storage });
      const latest = [...sessions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
      if (!latest || !callbacks.onContinueSession) return;
      continueSession = latest;
      continueBtn.hidden = false;
      continueBtn.textContent = tl('continue.cta');
    } catch {
      continueSession = null;
      continueBtn.hidden = true;
    }
    renderDraft();
  }

  void resolveContinueSession();

  return { root: panel };
}
