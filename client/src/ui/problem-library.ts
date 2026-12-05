import {
  formatUsd,
  levelOf,
  questXpPreview,
  totalXp,
  filterProblems,
  getProblem,
  listProblemsByDifficulty,
  localizeProblem,
  type Difficulty,
  type Problem,
} from '@sdq/shared';
import type { LeaderboardEntry, DesignSessionRecord } from '@sdq/shared';
import { getLocale, setLocale, type Locale } from '../i18n/locale';
import { t } from '../i18n/t';
import type { GameMode } from '../test-hook';
import { SANDBOX_PROBLEM_ID } from '@sdq/shared';
import { difficultyLabel } from './briefing-panel';
import {
  completionPercentByDifficulty,
  countCompletedByDifficulty,
  isProblemCompleted,
  loadProgress,
} from '../storage/progress';
import { loadNickname } from '../storage/nickname';
import { listSessions, type ListSessionsQuery, type SessionsApiOptions } from '../sessions/sessions-api';
import {
  DEFAULT_EDGE_FLAGS,
  loadEdgeFlags,
  type EdgeFlags,
} from '../config/edge-flags';
import { mountAuthUi, type AuthUi, type MountAuthUiOptions } from '../auth/auth-ui';
import { mountLeaderboardPanel } from './leaderboard-panel';
import { uiIcon } from '../theme/runes';
import { nextQuest } from '../storage/next-quest';
import { loadProgressState } from '../storage/progress';
import { isProgressSynced, syncProgress } from '../progress/progress-sync';
import { mountProfilePanel } from './profile-panel';

export type LibraryFilter = Difficulty | 'all';

export interface LibrarySelection {
  problemId: string;
  mode: GameMode;
  guided?: boolean;
  /** Free lab with a starter design and an incident drill already running (F4). */
  incident?: boolean;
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
  listSessionsFn?: (
    query: ListSessionsQuery,
    options?: SessionsApiOptions,
  ) => Promise<DesignSessionRecord[]>;
  /** Return null/empty to hide continue shortcut without remote calls. */
  getNickname?: () => string | null;
  fetchLeaderboard?: (
    problemId: string,
  ) => Promise<{ problemId: string; entries: LeaderboardEntry[] }>;
  /** Preloaded Edge Config flags (tests / bootstrap). */
  edgeFlags?: EdgeFlags;
  /** Injectable Edge Config loader; defaults to loadEdgeFlags. */
  loadEdgeFlagsFn?: () => Promise<EdgeFlags>;
  /** Skip mounting auth UI (tests that only exercise library chrome). */
  skipAuthUi?: boolean;
  authUiOptions?: Omit<MountAuthUiOptions, 'storage' | 'onAuthChange'>;
}

export interface ProblemLibraryPanel {
  root: HTMLElement;
  setFilter(filter: LibraryFilter): void;
  getFilter(): LibraryFilter;
}

export const DIFFICULTY_BADGES: Record<Difficulty, string> = {
  easy: '◇',
  medium: '◈',
  hard: '◆',
};

export function shouldWarnHardSelection(
  problem: Problem,
  completedEasyCount: number,
): boolean {
  return problem.difficulty === 'hard' && completedEasyCount === 0;
}

export function shouldWarnSpeedrunMedium(
  mode: GameMode,
  problem: Problem,
  completedEasyCount: number,
): boolean {
  return (
    mode === 'speedrun' &&
    problem.difficulty === 'medium' &&
    completedEasyCount < 2
  );
}

function injectLibraryStyles(root: HTMLElement): void {
  if (document.getElementById('sdq-library-styles')) {
    return;
  }

  const style = document.createElement('style');
  style.id = 'sdq-library-styles';
  style.textContent = `
    .sdq-library {
      position: fixed;
      inset: 0;
      display: flex;
      flex-direction: column;
      background: var(--g-abyss);
      z-index: 20;
      overflow: hidden;
      font: 400 16px/1.5 var(--g-font-body);
      color: var(--g-bone);
    }
    .sdq-library__scroll {
      flex: 1;
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
      padding: max(16px, env(safe-area-inset-top)) 24px calc(48px + env(safe-area-inset-bottom));
    }
    .sdq-library__inner { width: min(1200px, 100%); margin: 0 auto; display: grid; gap: 32px; }
    .sdq-library__header {
      display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;
      padding: 8px 0 16px; border-bottom: 1px solid var(--g-line-iron);
    }
    .sdq-library__brand {
      display: inline-flex; align-items: center; gap: 10px; min-height: var(--g-touch);
      color: var(--g-bone); text-decoration: none; font: 700 26px/1 var(--g-font-display);
    }
    .sdq-library__brand svg { width: 22px; height: 22px; color: var(--g-arcane); }
    .sdq-library__header-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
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
    .sdq-library__locale-btn--active, .sdq-library__locale-btn[aria-pressed="true"] { background: var(--g-arcane-night); color: var(--g-bone); }
    .sdq-library__titlebar { display: flex; align-items: baseline; gap: 16px; flex-wrap: wrap; }
    .sdq-library__title { margin: 0; font: 700 40px/1.05 var(--g-font-display); }
    .sdq-library__count { font: 500 14px var(--g-font-mono); color: var(--g-ash); }
    .sdq-library__subtitle { margin: -20px 0 0; color: var(--g-ash); max-width: 65ch; }
    .sdq-library__next-wrap { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 32px; align-items: start; }
    .sdq-library__h2 { margin: 0 0 12px; font: 700 22px/1.2 var(--g-font-body); }
    .sdq-library__next {
      display: grid; gap: 12px; padding: 24px; background: var(--g-crypt);
      border: 1px solid var(--g-line-rune); border-radius: var(--g-r-panel);
    }
    .sdq-library__next-title { margin: 0; font: 700 30px/1.1 var(--g-font-body); }
    .sdq-library__company { color: var(--g-dust); font-weight: 400; font-size: 0.6em; margin-left: 8px; }
    .sdq-library__next-desc { margin: 0; color: var(--g-ash); max-width: 65ch; }
    .sdq-library__next-why { margin: 0; color: var(--g-dust); font-size: 15px; }
    .sdq-library__meta-row { display: flex; flex-wrap: wrap; gap: 16px; align-items: center; color: var(--g-ash); font-size: 14px; }
    .sdq-library__mono { font-family: var(--g-font-mono); font-variant-numeric: tabular-nums; }
    .sdq-library__next-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .sdq-library__next-actions .sdq-btn--primary { min-height: 52px; padding: 0 24px; font-size: 17px; }
    .sdq-library__textlink {
      min-height: var(--g-touch); padding: 0 4px; background: none; border: 0; color: var(--g-arcane);
      font: 500 15px var(--g-font-body); text-decoration: underline; text-underline-offset: 3px; cursor: pointer;
    }
    .sdq-library__textlink:hover { color: var(--g-arcane-hi); }
    .sdq-library__sandbox { display: grid; gap: 8px; align-content: start; padding-top: 44px; }
    .sdq-library__sandbox h3 { margin: 0; font: 700 17px var(--g-font-body); }
    .sdq-library__sandbox-blurb { margin: 0; color: var(--g-ash); font-size: 15px; }
    .sdq-library__sandbox .sdq-btn { justify-self: start; }
    .sdq-library__resume { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .sdq-library__resume[hidden], .sdq-library__continue[hidden] { display: none; }
    .sdq-library__filters { display: flex; gap: 8px; flex-wrap: wrap; }
    .sdq-library__filter {
      min-height: 36px; padding: 0 12px; display: inline-flex; align-items: center; gap: 6px;
      border: 1px solid var(--g-line-rune); background: transparent; color: var(--g-ash);
      border-radius: var(--g-r-ctl); font: 500 14px var(--g-font-body); cursor: pointer;
    }
    .sdq-library__filter:hover { border-color: var(--g-arcane-hi); color: var(--g-bone); }
    .sdq-library__filter--active, .sdq-library__filter[aria-pressed="true"] { color: var(--g-bone); border-color: var(--g-arcane); background: var(--g-arcane-night); }
    .sdq-library__filter-count { font: 600 12px var(--g-font-mono); }
    .sdq-library__acts { display: grid; gap: 32px; }
    .sdq-library__act[hidden] { display: none; }
    .sdq-library__act-head {
      display: flex; align-items: center; gap: 12px; padding-bottom: 10px; border-bottom: 1px solid var(--g-line-iron);
    }
    .sdq-library__act-title { margin: 0; font: 700 20px var(--g-font-body); display: inline-flex; align-items: center; gap: 8px; }
    .sdq-library__act-title::before { content: ""; width: 9px; height: 9px; transform: rotate(45deg); border: 1px solid var(--g-arcane); }
    .sdq-library__act[data-difficulty="easy"] .sdq-library__act-title::before { background: var(--g-ok); border-color: var(--g-ok); }
    .sdq-library__act[data-difficulty="medium"] .sdq-library__act-title::before { background: var(--g-warn); border-color: var(--g-warn); }
    .sdq-library__act[data-difficulty="hard"] .sdq-library__act-title::before { background: var(--g-hot); border-color: var(--g-hot); }
    .sdq-library__meter { width: 120px; height: 6px; background: var(--g-stone-hi); border-radius: 1px; overflow: hidden; }
    .sdq-library__meter > span { display: block; height: 100%; background: var(--g-arcane); }
    .sdq-library__progress-item { font: 500 13px var(--g-font-mono); color: var(--g-ash); }
    .sdq-library__act-note { margin: 8px 0 0; color: var(--g-dust); font-size: 14px; }
    .sdq-library__rows { list-style: none; margin: 0; padding: 0; }
    .sdq-library__problem {
      position: relative; display: grid; grid-template-columns: minmax(0, 2.2fr) minmax(0, 1.4fr) 64px 72px 128px auto;
      gap: 12px; align-items: center; min-height: 56px; padding: 6px 12px;
      border-bottom: 1px solid var(--g-line-iron);
    }
    .sdq-library__problem:hover { background: var(--g-crypt); }
    .sdq-library__problem[hidden] { display: none; }
    .sdq-library__problem-title { margin: 0; font: 700 17px/1.25 var(--g-font-body); min-width: 0; }
    .sdq-library__row-link { color: var(--g-bone); text-decoration: none; }
    .sdq-library__row-link::after { content: ""; position: absolute; inset: 0; }
    .sdq-library__row-link:focus-visible { box-shadow: none; outline: none; }
    .sdq-library__problem:has(.sdq-library__row-link:focus-visible) { box-shadow: inset 0 0 0 2px var(--g-arcane-hi); }
    .sdq-library__row-link:hover { color: var(--g-arcane-hi); }
    .sdq-library__badge {
      position: relative; z-index: 1; margin-left: 8px; padding: 0 6px; min-height: 24px;
      border: 0; background: none; color: var(--g-arcane); font: 500 13px var(--g-font-body); vertical-align: middle;
    }
    button.sdq-library__badge { cursor: pointer; text-decoration: underline; text-underline-offset: 3px; min-height: 32px; }
    .sdq-library__badge--new { color: var(--g-rare); }
    .sdq-library__tags { margin: 0; font: 400 12px var(--g-font-mono); color: var(--g-dust); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sdq-library__meta { margin: 0; font: 400 13px var(--g-font-mono); color: var(--g-ash); }
    .sdq-library__score { font: 600 13px var(--g-font-mono); color: var(--g-ok); display: inline-flex; align-items: center; gap: 4px; }
    .sdq-library__status { display: inline-flex; align-items: center; gap: 10px; min-width: 0; }
    .sdq-library__budget { font: 600 13px var(--g-font-mono); color: var(--g-unique); display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
    .sdq-library__budget svg, .sdq-library__score svg { width: 16px; height: 16px; flex: none; }
    .sdq-library__xp { font: 600 13px var(--g-font-mono); color: var(--g-arcane); white-space: nowrap; }
    .sdq-library__actions { position: relative; z-index: 1; display: flex; gap: 4px; justify-content: flex-end; }
    .sdq-library__action {
      min-height: 36px; padding: 0 10px; display: inline-flex; align-items: center; gap: 6px;
      border: 1px solid transparent; background: none; color: var(--g-ash); border-radius: var(--g-r-ctl);
      font: 700 14px var(--g-font-body); cursor: pointer;
    }
    .sdq-library__action:hover:not(:disabled) { background: var(--g-stone); border-color: var(--g-line-iron); color: var(--g-bone); }
    .sdq-library__action:disabled { opacity: 0.45; cursor: not-allowed; }
    .sdq-library__action svg { width: 18px; height: 18px; }
    .sdq-library__action--icon { width: 36px; padding: 0; justify-content: center; }
    .sdq-library__show-more { margin-top: 8px; }
    .sdq-library__footer { display: flex; gap: 24px; flex-wrap: wrap; padding-top: 16px; border-top: 1px solid var(--g-line-iron); }
    .sdq-library__footer a { color: var(--g-arcane); min-height: var(--g-touch); display: inline-flex; align-items: center; }
    .sdq-library__warning, .sdq-library__edge-banner {
      padding: 12px 16px; border-radius: var(--g-r-panel); border: 1px solid var(--g-warn);
      background: var(--g-stone); color: var(--g-bone);
    }
    .sdq-library__edge-banner--maintenance { border-color: var(--g-hot); background: var(--g-hot-night); }
    .sdq-library__warning[hidden], .sdq-library__edge-banner[hidden] { display: none; }
    @media (max-width: 1000px) {
      .sdq-library__next-wrap { grid-template-columns: 1fr; gap: 16px; }
      .sdq-library__sandbox { padding-top: 0; }
      .sdq-library__problem { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: "title actions" "meta actions"; gap: 2px 8px; padding: 8px 4px; }
      .sdq-library__problem-title { grid-area: title; }
      .sdq-library__tags { display: none; }
      .sdq-library__problem > .sdq-library__meta-group { grid-area: meta; display: flex; gap: 12px; }
      .sdq-library__actions { grid-area: actions; }
    }
    @media (max-width: 900px) {
      .sdq-library__scroll { padding-left: 16px; padding-right: 16px; }
      .sdq-library__title { font-size: 32px; }
      .sdq-library__next { padding: 18px; }
      .sdq-library__next-title { font-size: 24px; }
      .sdq-library__filter, .sdq-library__action, .sdq-library__locale-btn { min-height: var(--g-touch); }
      .sdq-library__action--icon { width: var(--g-touch); }
      .sdq-library__filters { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
      .sdq-library__brand { font-size: 21px; }
      .sdq-library__meter { width: 72px; }
      .sdq-library__speedrun-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
    }
    @media (max-width: 600px) {
      .sdq-library__header { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
      .sdq-library__header-actions { display: contents; }
      .sdq-library__locale { grid-column: 2; grid-row: 1; justify-self: end; }
      .sdq-library__sessions, .sdq-library__auth { grid-row: 2; }
      .sdq-library__crest { grid-row: 3; grid-column: 1 / -1; justify-self: start; }
      .sdq-library__sessions { justify-self: start; }
      .sdq-library__auth { justify-self: end; }
      .sdq-library__subtitle { display: none; }
    }
    @media (min-width: 1001px) {
      .sdq-library__problem > .sdq-library__meta-group { display: contents; }
    }
  `;
  root.append(style);
}

export function mountProblemLibrary(
  container: HTMLElement,
  callbacks: ProblemLibraryCallbacks,
  storage?: Storage,
): ProblemLibraryPanel {
  injectLibraryStyles(document.head);

  let currentFilter: LibraryFilter = 'all';
  let pendingOnly = false;
  let budgetOnly = false;
  let warningMessage: string | null = null;
  let warningKind: 'hard' | 'speedrunMedium' | null = null;
  let currentLocale: Locale = getLocale(storage);
  let edgeFlags: EdgeFlags = callbacks.edgeFlags
    ? { ...callbacks.edgeFlags }
    : { ...DEFAULT_EDGE_FLAGS };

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
  brand.href = '/?intro=1';
  brand.setAttribute('data-testid', 'library-brand');
  const brandText = document.createElement('span');
  brandText.textContent = 'System Design Quest';
  brand.append(uiIcon('spiral'), brandText);

  const headerActions = document.createElement('div');
  headerActions.className = 'sdq-library__header-actions';

  const localeGroup = document.createElement('div');
  localeGroup.className = 'sdq-library__locale';
  localeGroup.setAttribute('role', 'group');
  localeGroup.setAttribute('aria-label', 'Language / Idioma');

  const localeEnButton = document.createElement('button');
  localeEnButton.type = 'button';
  localeEnButton.className = 'sdq-library__locale-btn';
  localeEnButton.setAttribute('data-testid', 'locale-en');
  localeEnButton.textContent = t('library.locale.en', currentLocale, storage);

  const localePtButton = document.createElement('button');
  localePtButton.type = 'button';
  localePtButton.className = 'sdq-library__locale-btn';
  localePtButton.setAttribute('data-testid', 'locale-pt-BR');
  localePtButton.textContent = t('library.locale.ptBR', currentLocale, storage);

  localeGroup.append(localeEnButton, localePtButton);

  const sessionsButton = document.createElement('button');
  sessionsButton.type = 'button';
  sessionsButton.className = 'sdq-btn sdq-library__sessions';
  sessionsButton.setAttribute('data-testid', 'library-open-sessions');
  sessionsButton.addEventListener('click', () => {
    callbacks.onOpenSessions?.();
  });

  const authHost = document.createElement('div');
  authHost.className = 'sdq-library__auth';
  authHost.setAttribute('data-testid', 'library-auth');

  const crest = document.createElement('button');
  crest.type = 'button';
  crest.className = 'sdq-library__crest';
  crest.setAttribute('data-testid', 'library-crest');
  let accountNickname: string | null = null;
  const renderCrest = (): void => {
    let state;
    try {
      state = loadProgressState(storage);
    } catch {
      crest.hidden = true;
      return;
    }
    const xp = totalXp(state);
    const level = levelOf(xp);
    const fmt = (n: number) => new Intl.NumberFormat(currentLocale === 'en' ? 'en-US' : 'pt-BR').format(n);
    const hex = document.createElement('span');
    hex.className = 'sdq-library__crest-hex';
    hex.setAttribute('aria-hidden', 'true');
    const hexNum = document.createElement('span');
    hexNum.textContent = String(level.level);
    hex.append(hexNum);
    const name = document.createElement('span');
    name.className = 'sdq-library__crest-name';
    const titleText = t(`level.title.${level.title}`, currentLocale, storage);
    const who = accountNickname ?? t('sessions.guest', currentLocale, storage);
    const titleEl = document.createElement('i');
    titleEl.textContent = titleText;
    name.append(document.createTextNode(`${who} · `), titleEl);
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
    crest.setAttribute(
      'aria-label',
      t('profile.open', currentLocale, storage)
        .replace('{level}', `${level.level} · ${titleText}`)
        .replace('{xp}', fmt(xp)),
    );
  };
  crest.addEventListener('click', () => {
    mountProfilePanel(loadProgressState(storage), { synced: isProgressSynced(), onClose: () => crest.focus() });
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
        if (me.authenticated && me.publicNickname && me.publicNickname !== lastContinueNickname) {
          void resolveContinueSession();
        }
        if (me.authenticated && me.publicNickname) {
          void syncProgress({ storage }).then((state) => {
            if (state) renderCrest();
          });
        }
      },
    });
  }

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

  const warning = document.createElement('div');
  warning.className = 'sdq-library__warning';
  warning.setAttribute('data-testid', 'library-warning');
  warning.setAttribute('role', 'status');
  warning.hidden = true;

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
    if (continueSession) {
      callbacks.onContinueSession?.(continueSession);
    }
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
  discardDraftBtn.className = 'sdq-library__textlink sdq-library__draft-discard';
  discardDraftBtn.setAttribute('data-testid', 'discard-draft');
  discardDraftBtn.addEventListener('click', () => {
    callbacks.onDiscardDraft?.();
    draftRow.hidden = true;
  });
  draftRow.append(resumeDraftBtn, discardDraftBtn);

  const renderDraft = (): void => {
    const draft = callbacks.getLocalDraft?.() ?? null;
    const problem = draft ? getProblem(draft.problemId) : undefined;
    if (!draft || !problem || !callbacks.onResumeDraft) {
      draftRow.hidden = true;
      return;
    }
    draftRow.hidden = false;
    resumeDraftBtn.textContent = `${t('continue.cta', currentLocale, storage)} · ${localizeProblem(problem, currentLocale).title}`;
    discardDraftBtn.textContent = t('draft.discard', currentLocale, storage);
  };

  /* "Continue de onde parou": the one primary action on the board. */
  const nextWrap = document.createElement('div');
  nextWrap.className = 'sdq-library__next-wrap';
  const nextCol = document.createElement('section');
  const nextHeading = document.createElement('h2');
  nextHeading.className = 'sdq-library__h2';
  nextHeading.id = 'sdq-library-next-h';
  nextCol.setAttribute('aria-labelledby', nextHeading.id);
  const nextCard = document.createElement('article');
  nextCard.className = 'sdq-library__next';
  nextCard.setAttribute('data-testid', 'library-next');
  nextCol.append(nextHeading, draftRow, continueBtn, nextCard);

  const sandboxHero = document.createElement('aside');
  sandboxHero.className = 'sdq-library__sandbox';
  sandboxHero.setAttribute('data-testid', 'library-sandbox');
  const sandboxTitle = document.createElement('h3');
  const sandboxBlurb = document.createElement('p');
  sandboxBlurb.className = 'sdq-library__sandbox-blurb';
  sandboxBlurb.setAttribute('data-testid', 'library-sandbox-blurb');
  const sandboxBtn = document.createElement('button');
  sandboxBtn.type = 'button';
  sandboxBtn.className = 'sdq-btn sdq-library__sandbox-btn';
  sandboxBtn.setAttribute('data-testid', 'library-sandbox-cta');
  sandboxBtn.addEventListener('click', () => {
    if (edgeFlags.maintenance) {
      syncEdgeBanner();
      return;
    }
    callbacks.onSelect({ problemId: SANDBOX_PROBLEM_ID, mode: 'sandbox' });
  });
  const incidentBtn = document.createElement('button');
  incidentBtn.type = 'button';
  incidentBtn.className = 'sdq-btn sdq-library__sandbox-btn';
  incidentBtn.setAttribute('data-testid', 'library-incident-cta');
  incidentBtn.append(uiIcon('flame'), document.createTextNode(''));
  incidentBtn.addEventListener('click', () => {
    if (edgeFlags.maintenance) {
      syncEdgeBanner();
      return;
    }
    callbacks.onSelect({ problemId: SANDBOX_PROBLEM_ID, mode: 'sandbox', incident: true });
  });
  const labActions = document.createElement('div');
  labActions.className = 'sdq-library__next-actions';
  labActions.append(sandboxBtn, incidentBtn);
  sandboxHero.append(sandboxTitle, sandboxBlurb, labActions);
  nextWrap.append(nextCol, sandboxHero);

  const filters = document.createElement('div');
  filters.className = 'sdq-library__filters';
  filters.setAttribute('role', 'group');

  const progressRow = document.createElement('div');
  progressRow.className = 'sdq-library__progress';
  progressRow.setAttribute('data-testid', 'library-progress');

  const grid = document.createElement('div');
  grid.className = 'sdq-library__acts';
  grid.setAttribute('data-testid', 'library-grid');
  grid.id = 'sdq-library-list';
  progressRow.append(grid);

  const footer = document.createElement('footer');
  footer.className = 'sdq-library__footer';
  const introLink = document.createElement('a');
  introLink.href = '/?intro=1';
  introLink.setAttribute('data-testid', 'library-intro-link');
  const repoLink = document.createElement('a');
  repoLink.href = 'https://github.com/IEwerthonDev/system-design-quest';
  repoLink.rel = 'noopener';
  repoLink.target = '_blank';
  footer.append(introLink, repoLink);

  inner.append(header, titlebar, subtitle, edgeBanner, warning, nextWrap, filters, progressRow, footer);
  scroll.append(inner);
  panel.append(scroll);
  container.append(panel);

  const leaderboardPanel = mountLeaderboardPanel(container, {
    fetchLeaderboard: callbacks.fetchLeaderboard,
  });

  let showAll: Record<Difficulty, boolean> = { easy: true, medium: false, hard: false };
  const VISIBLE_BY_DEFAULT = 3;

  const idsForDifficulty = (difficulty: Difficulty) =>
    listProblemsByDifficulty(difficulty).map((problem) => problem.id);

  const getCompletedEasyCount = (): number =>
    countCompletedByDifficulty('easy', idsForDifficulty, storage).completed;

  const localized = (problem: Problem): Problem => localizeProblem(problem, currentLocale);

  const renderLocaleButtons = (): void => {
    localeEnButton.className = `sdq-library__locale-btn${
      currentLocale === 'en' ? ' sdq-library__locale-btn--active' : ''
    }`;
    localePtButton.className = `sdq-library__locale-btn${
      currentLocale === 'pt-BR' ? ' sdq-library__locale-btn--active' : ''
    }`;
    localeEnButton.setAttribute('aria-pressed', currentLocale === 'en' ? 'true' : 'false');
    localePtButton.setAttribute('aria-pressed', currentLocale === 'pt-BR' ? 'true' : 'false');
  };

  const completedIds = (): Set<string> => new Set(Object.keys(loadProgress(storage).completions));

  const renderNext = (): void => {
    nextCard.replaceChildren();
    const done = completedIds();
    const problem = nextQuest(filterProblems({ difficulty: 'all' }), done);
    if (!problem) {
      nextCol.hidden = true;
      return;
    }
    nextCol.hidden = false;
    const view = localized(problem);
    const firstVisit = done.size === 0;
    const h = document.createElement('h3');
    h.className = 'sdq-library__next-title';
    h.textContent = view.title;
    const company = document.createElement('span');
    company.className = 'sdq-library__company';
    company.textContent = view.company;
    h.append(company);
    const desc = document.createElement('p');
    desc.className = 'sdq-library__next-desc';
    desc.textContent = view.description.length > 240 ? `${view.description.slice(0, 237)}…` : view.description;
    const why = document.createElement('p');
    why.className = 'sdq-library__next-why';
    why.textContent = firstVisit
      ? t('library.next.first', currentLocale, storage)
      : done.size === 1
        ? t('library.next.whyOne', currentLocale, storage)
        : t('library.next.why', currentLocale, storage).replace('{n}', String(done.size));
    const meta = document.createElement('div');
    meta.className = 'sdq-library__meta-row';
    const diff = document.createElement('span');
    diff.textContent = difficultyLabel(problem.difficulty);
    const mins = document.createElement('span');
    mins.className = 'sdq-library__mono';
    mins.textContent = `~${problem.estimatedMinutes.study} min`;
    const xpPreview = document.createElement('span');
    xpPreview.className = 'sdq-library__mono sdq-library__xp';
    xpPreview.textContent = `+${questXpPreview(problem)} XP`;
    meta.append(diff, mins, xpPreview);
    if (problem.costBudget) {
      const cap = document.createElement('span');
      cap.className = 'sdq-library__budget';
      cap.append(uiIcon('coin'), document.createTextNode(t('library.budget.cap', currentLocale, storage).replace('{usd}', formatUsd(problem.costBudget.monthlyUsd, currentLocale))));
      meta.append(cap);
    }
    const actions = document.createElement('div');
    actions.className = 'sdq-library__next-actions';
    const guided = firstVisit && problem.isTutorial === true;
    const primary = document.createElement('button');
    primary.type = 'button';
    primary.className = 'sdq-btn sdq-btn--primary';
    primary.setAttribute('data-testid', 'library-next-study');
    primary.textContent = guided
      ? t('library.next.startGuided', currentLocale, storage)
      : t('library.action.study', currentLocale, storage);
    primary.disabled = edgeFlags.maintenance;
    primary.addEventListener('click', () => {
      if (guided) {
        if (edgeFlags.maintenance) return syncEdgeBanner();
        callbacks.onSelect({ problemId: problem.id, mode: 'study', guided: true });
        return;
      }
      handleSelect(problem, 'study');
    });
    const speed = document.createElement('button');
    speed.type = 'button';
    speed.className = 'sdq-btn';
    speed.setAttribute('data-testid', 'library-next-speedrun');
    speed.append(uiIcon('hourglass'), document.createTextNode(t('library.action.speedrun', currentLocale, storage)));
    speed.disabled = edgeFlags.maintenance;
    speed.addEventListener('click', () => handleSelect(problem, 'speedrun'));
    actions.append(primary, speed);
    if (firstVisit) {
      const skip = document.createElement('button');
      skip.type = 'button';
      skip.className = 'sdq-library__textlink';
      skip.setAttribute('data-testid', 'library-next-skip');
      skip.textContent = t('library.next.skip', currentLocale, storage);
      skip.addEventListener('click', () => {
        showAll = { easy: true, medium: true, hard: true };
        renderGrid();
        grid.scrollIntoView?.({ block: 'start' });
        grid.querySelector<HTMLElement>('.sdq-library__row-link')?.focus();
      });
      actions.append(skip);
    }
    nextCard.append(h, desc, why, meta, actions);
  };

  const renderChrome = (): void => {
    title.textContent = t('library.title', currentLocale, storage);
    subtitle.textContent = t('library.subtitle', currentLocale, storage);
    sessionsButton.textContent = t('library.sessions', currentLocale, storage);
    continueBtn.textContent = t('continue.cta', currentLocale, storage);
    nextHeading.textContent = t('library.next.title', currentLocale, storage);
    sandboxTitle.textContent = t('library.sandbox.title', currentLocale, storage);
    sandboxBlurb.textContent = t('library.sandbox.blurb', currentLocale, storage);
    sandboxBtn.textContent = t('library.action.sandbox', currentLocale, storage);
    sandboxBtn.disabled = edgeFlags.maintenance;
    incidentBtn.lastChild!.textContent = t('incident.start', currentLocale, storage);
    incidentBtn.disabled = edgeFlags.maintenance;
    introLink.textContent = t('library.introLink', currentLocale, storage);
    repoLink.textContent = t('library.repoLink', currentLocale, storage);
    brand.setAttribute('aria-label', `System Design Quest · ${t('library.introLink', currentLocale, storage)}`);
    const all = filterProblems({ difficulty: 'all' });
    const done = all.filter((p) => isProblemCompleted(p.id, storage)).length;
    totalCount.textContent = t('library.doneCount', currentLocale, storage)
      .replace('{done}', String(done))
      .replace('{total}', String(all.length));
    renderLocaleButtons();
    renderDraft();
    renderNext();
    renderCrest();
  };

  const renderProgress = (): void => undefined;

  const FILTERS: Array<{ id: 'all' | 'pending' | 'budget'; key: string }> = [
    { id: 'all', key: 'library.filter.all' },
    { id: 'pending', key: 'library.filter.pending' },
    { id: 'budget', key: 'library.filter.budget' },
  ];

  const renderFilters = (): void => {
    filters.replaceChildren();
    filters.setAttribute('aria-label', t('library.filter.label', currentLocale, storage));
    const total = filterProblems({ difficulty: 'all' }).length;
    for (const option of FILTERS) {
      const button = document.createElement('button');
      button.type = 'button';
      const active =
        (option.id === 'pending' && pendingOnly) ||
        (option.id === 'budget' && budgetOnly) ||
        (option.id === 'all' && !pendingOnly && !budgetOnly && currentFilter === 'all');
      button.className = `sdq-library__filter${active ? ' sdq-library__filter--active' : ''}`;
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute('data-testid', `library-filter-${option.id}`);
      if (option.id === 'budget') button.append(uiIcon('coin'));
      button.append(document.createTextNode(t(option.key, currentLocale, storage)));
      if (option.id === 'all') {
        const count = document.createElement('span');
        count.className = 'sdq-library__filter-count';
        count.textContent = String(total);
        button.append(count);
      }
      button.addEventListener('click', () => {
        pendingOnly = option.id === 'pending';
        budgetOnly = option.id === 'budget';
        currentFilter = 'all';
        warningMessage = null;
        warningKind = null;
        syncWarning();
        renderFilters();
        renderGrid();
      });
      filters.append(button);
    }
  };

  const syncWarning = (): void => {
    if (warningKind === 'hard') {
      warningMessage = t('library.warn.hard', currentLocale, storage);
    } else if (warningKind === 'speedrunMedium') {
      warningMessage = t('library.warn.speedrunMedium', currentLocale, storage);
    }

    if (warningMessage) {
      warning.textContent = warningMessage;
      warning.hidden = false;
    } else {
      warning.hidden = true;
      warning.textContent = '';
    }
  };

  const handleSelect = (problem: Problem, mode: GameMode): void => {
    if (edgeFlags.maintenance) {
      syncEdgeBanner();
      return;
    }

    const completedEasy = getCompletedEasyCount();

    if (shouldWarnHardSelection(problem, completedEasy)) {
      warningKind = 'hard';
      warningMessage = t('library.warn.hard', currentLocale, storage);
      syncWarning();
    } else if (shouldWarnSpeedrunMedium(mode, problem, completedEasy)) {
      warningKind = 'speedrunMedium';
      warningMessage = t('library.warn.speedrunMedium', currentLocale, storage);
      syncWarning();
    } else {
      warningKind = null;
      warningMessage = null;
      syncWarning();
    }

    callbacks.onSelect({ problemId: problem.id, mode });
  };

  const syncEdgeBanner = (): void => {
    const parts: string[] = [];
    if (edgeFlags.maintenance) {
      parts.push(
        edgeFlags.bannerText.trim() ||
          t('library.maintenance', currentLocale, storage),
      );
    } else if (edgeFlags.bannerText.trim()) {
      parts.push(edgeFlags.bannerText.trim());
    }
    if (parts.length === 0) {
      edgeBanner.hidden = true;
      edgeBanner.textContent = '';
      edgeBanner.classList.remove('sdq-library__edge-banner--maintenance');
      return;
    }
    edgeBanner.hidden = false;
    edgeBanner.textContent = parts.join(' ');
    edgeBanner.classList.toggle(
      'sdq-library__edge-banner--maintenance',
      edgeFlags.maintenance,
    );
  };

  const renderProblemCard = (problem: Problem): HTMLElement => {
    const view = localized(problem);
    const completion = loadProgress(storage).completions[problem.id];
    const completed = Boolean(completion);
    const cardEl = document.createElement('li');
    cardEl.className = `sdq-library__problem${completed ? ' sdq-library__problem--completed' : ''}`;
    cardEl.setAttribute('data-testid', `problem-card-${problem.id}`);

    const problemTitle = document.createElement('h3');
    problemTitle.className = 'sdq-library__problem-title';
    const link = document.createElement('a');
    link.className = 'sdq-library__row-link';
    link.href = '#';
    link.setAttribute('data-testid', `problem-study-${problem.id}`);
    const titleText = document.createElement('span');
    titleText.setAttribute('data-testid', `problem-title-${problem.id}`);
    titleText.textContent = view.title;
    link.append(titleText);
    link.setAttribute('aria-disabled', String(edgeFlags.maintenance));
    link.setAttribute('aria-label', `${view.title} · ${t('library.action.study', currentLocale, storage)}`);
    link.addEventListener('click', (ev) => {
      ev.preventDefault();
      handleSelect(problem, 'study');
    });
    const company = document.createElement('span');
    company.className = 'sdq-library__company';
    company.textContent = view.company;
    problemTitle.append(link, company);

    if (problem.isTutorial) {
      const tutorial = document.createElement('button');
      tutorial.type = 'button';
      tutorial.className = 'sdq-library__badge sdq-library__badge--tutorial';
      tutorial.setAttribute('data-testid', `problem-tutorial-${problem.id}`);
      tutorial.textContent = t('library.badge.tutorial', currentLocale, storage);
      tutorial.setAttribute('aria-label', t('library.action.tutorial', currentLocale, storage));
      tutorial.title = t('library.action.tutorial', currentLocale, storage);
      tutorial.disabled = edgeFlags.maintenance;
      tutorial.addEventListener('click', () => {
        if (edgeFlags.maintenance) {
          syncEdgeBanner();
          return;
        }
        callbacks.onSelect({ problemId: problem.id, mode: 'study', guided: true });
      });
      problemTitle.append(tutorial);
    }

    if (edgeFlags.newProblemIds.includes(problem.id)) {
      const neu = document.createElement('span');
      neu.className = 'sdq-library__badge sdq-library__badge--new';
      neu.setAttribute('data-testid', `library-new-badge-${problem.id}`);
      neu.textContent = t('library.badge.new', currentLocale, storage);
      problemTitle.append(neu);
    }

    const tags = document.createElement('p');
    tags.className = 'sdq-library__tags';
    tags.textContent = problem.tags.slice(0, 3).join(' · ');

    const metaGroup = document.createElement('div');
    metaGroup.className = 'sdq-library__meta-group';
    const meta = document.createElement('p');
    meta.className = 'sdq-library__meta';
    meta.textContent = `~${problem.estimatedMinutes.study} min`;
    const score = document.createElement('span');
    score.className = 'sdq-library__score';
    if (completion) {
      const label = document.createElement('span');
      label.className = 'sr-only';
      label.textContent = `${t('library.badge.completed', currentLocale, storage)}: `;
      score.append(label, uiIcon('check'), document.createTextNode(String(completion.score)));
    }
    const xpCell = document.createElement('span');
    xpCell.className = 'sdq-library__xp';
    xpCell.setAttribute('data-testid', `problem-xp-${problem.id}`);
    xpCell.textContent = `+${questXpPreview(problem)} XP`;
    const status = document.createElement('span');
    status.className = 'sdq-library__status';
    status.append(score);
    if (problem.costBudget) {
      const budget = document.createElement('span');
      budget.className = 'sdq-library__budget';
      budget.setAttribute('data-testid', `problem-budget-${problem.id}`);
      const cap = formatUsd(problem.costBudget.monthlyUsd, currentLocale);
      const label = t('library.budget.cap', currentLocale, storage).replace('{usd}', cap);
      budget.title = label;
      const sr = document.createElement('span');
      sr.className = 'sr-only';
      sr.textContent = label;
      const visible = document.createElement('span');
      visible.setAttribute('aria-hidden', 'true');
      visible.textContent = cap;
      budget.append(uiIcon('coin'), visible, sr);
      status.append(budget);
    }
    metaGroup.append(meta, xpCell, status);

    const actions = document.createElement('div');
    actions.className = 'sdq-library__actions';

    const speedrunButton = document.createElement('button');
    speedrunButton.type = 'button';
    speedrunButton.className = 'sdq-library__action';
    speedrunButton.setAttribute('data-testid', `problem-speedrun-${problem.id}`);
    const speedLabel = document.createElement('span');
    speedLabel.className = 'sdq-library__speedrun-label';
    speedLabel.textContent = t('library.action.speedrun', currentLocale, storage);
    speedrunButton.append(uiIcon('hourglass'), speedLabel);
    speedrunButton.setAttribute('aria-label', `${t('library.action.speedrun', currentLocale, storage)} · ${view.title}`);
    speedrunButton.disabled = edgeFlags.maintenance;
    speedrunButton.addEventListener('click', () => handleSelect(problem, 'speedrun'));

    const rankingButton = document.createElement('button');
    rankingButton.type = 'button';
    rankingButton.className = 'sdq-library__action sdq-library__action--icon';
    rankingButton.setAttribute('data-testid', `problem-ranking-${problem.id}`);
    const rankingLabel = t('library.rankingOf', currentLocale, storage).replace('{title}', view.title);
    rankingButton.setAttribute('aria-label', rankingLabel);
    rankingButton.title = rankingLabel;
    rankingButton.append(uiIcon('crown'));
    rankingButton.addEventListener('click', () => {
      void leaderboardPanel.show(problem.id, view.title);
    });

    actions.append(speedrunButton, rankingButton);
    cardEl.append(problemTitle, tags, metaGroup, actions);

    return cardEl;
  };

  const renderGrid = (): void => {
    grid.replaceChildren();
    const done = completedIds();
    for (const difficulty of ['easy', 'medium', 'hard'] as const) {
      const all = filterProblems({ difficulty });
      const { completed, total } = countCompletedByDifficulty(difficulty, idsForDifficulty, storage);
      const percent = completionPercentByDifficulty(difficulty, idsForDifficulty, storage);
      const section = document.createElement('section');
      section.className = 'sdq-library__act';
      section.dataset.difficulty = difficulty;
      section.setAttribute('data-testid', `library-act-${difficulty}`);
      section.hidden = currentFilter !== 'all' && currentFilter !== difficulty;
      const head = document.createElement('div');
      head.className = 'sdq-library__act-head';
      const h = document.createElement('h2');
      h.className = 'sdq-library__act-title';
      h.textContent = difficultyLabel(difficulty);
      const meter = document.createElement('div');
      meter.className = 'sdq-library__meter';
      meter.setAttribute('role', 'img');
      meter.setAttribute('aria-label', `${percent}%`);
      const bar = document.createElement('span');
      bar.style.width = `${percent}%`;
      meter.append(bar);
      const progress = document.createElement('span');
      progress.className = 'sdq-library__progress-item';
      progress.setAttribute('data-testid', `library-progress-${difficulty}`);
      progress.setAttribute('data-progress-percent', String(percent));
      progress.dataset.difficulty = difficulty;
      progress.textContent = t('library.act.count', currentLocale, storage)
        .replace('{done}', String(completed))
        .replace('{total}', String(total));
      head.append(h, meter, progress);
      section.append(head);
      if (difficulty === 'hard' && getCompletedEasyCount() === 0) {
        const note = document.createElement('p');
        note.className = 'sdq-library__act-note';
        note.textContent = t('library.act.hardNote', currentLocale, storage);
        section.append(note);
      }
      const list = document.createElement('ul');
      list.className = 'sdq-library__rows';
      const filtered = section.hidden
        ? []
        : all.filter((p) => (!pendingOnly || !done.has(p.id)) && (!budgetOnly || Boolean(p.costBudget)));
      const expanded = showAll[difficulty] || currentFilter === difficulty;
      filtered.forEach((problem, i) => {
        const row = renderProblemCard(problem);
        if (!expanded && i >= VISIBLE_BY_DEFAULT) row.hidden = true;
        list.append(row);
      });
      section.append(list);
      const hiddenCount = expanded ? 0 : Math.max(0, filtered.length - VISIBLE_BY_DEFAULT);
      if (hiddenCount > 0) {
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'sdq-library__textlink sdq-library__show-more';
        more.setAttribute('data-testid', `library-show-more-${difficulty}`);
        more.textContent = t('library.showMore', currentLocale, storage).replace('{n}', String(hiddenCount));
        more.addEventListener('click', () => {
          showAll = { ...showAll, [difficulty]: true };
          renderGrid();
        });
        section.append(more);
      }
      grid.append(section);
    }
  };

  const refreshLocale = (): void => {
    currentLocale = getLocale(storage);
    renderChrome();
    syncEdgeBanner();
    renderFilters();
    renderProgress();
    syncWarning();
    renderGrid();
  };

  localeEnButton.addEventListener('click', () => {
    setLocale('en', storage);
    refreshLocale();
  });

  localePtButton.addEventListener('click', () => {
    setLocale('pt-BR', storage);
    refreshLocale();
  });

  refreshLocale();
  void loadProgress(storage);

  const applyEdgeFlags = (flags: EdgeFlags): void => {
    edgeFlags = { ...flags };
    syncEdgeBanner();
    renderGrid();
  };

  if (!callbacks.edgeFlags) {
    const loader = callbacks.loadEdgeFlagsFn ?? (() => loadEdgeFlags());
    void loader()
      .then(applyEdgeFlags)
      .catch(() => {
        applyEdgeFlags({ ...DEFAULT_EDGE_FLAGS });
      });
  }

  async function resolveContinueSession(): Promise<void> {
    continueSession = null;
    continueBtn.hidden = true;

    const nickname =
      callbacks.getNickname?.() ?? loadNickname(storage);
    lastContinueNickname = nickname;
    if (!nickname || nickname.trim() === '') {
      return;
    }

    const listFn = callbacks.listSessionsFn ?? listSessions;
    try {
      const sessions = await listFn(
        { nickname, status: 'in_progress' },
        { storage },
      );
      const latest = [...sessions].sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      )[0];
      if (!latest || !callbacks.onContinueSession) {
        return;
      }
      continueSession = latest;
      continueBtn.hidden = false;
      continueBtn.textContent = t('continue.cta', currentLocale, storage);
    } catch {
      continueSession = null;
      continueBtn.hidden = true;
    }
  }

  void resolveContinueSession();

  return {
    root: panel,
    setFilter(filter) {
      currentFilter = filter;
      pendingOnly = false;
      budgetOnly = false;
      renderFilters();
      renderGrid();
    },
    getFilter() {
      return currentFilter;
    },
  };
}
