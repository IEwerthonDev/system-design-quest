import { t, tReplace } from '../i18n/t';
import type { LeaderboardEntry, LeaderboardSeason } from '@sdq/shared';
import { formatElapsedMs } from './timer-panel';

export interface LeaderboardPanelOptions {
  fetchLeaderboard?: (
    problemId: string,
    season?: LeaderboardSeason,
  ) => Promise<{ problemId: string; entries: LeaderboardEntry[]; frozen?: boolean }>;
}

export interface LeaderboardShowOptions {
  /** Archived mission: only its frozen pre-v2 board, no tabs. */
  archived?: boolean;
  season?: LeaderboardSeason;
}

export interface LeaderboardPanel {
  root: HTMLElement;
  show(problemId: string, problemTitle: string, opts?: LeaderboardShowOptions): Promise<void>;
  hide(): void;
}

function injectLeaderboardStyles(root: HTMLElement): void {
  if (document.getElementById('sdq-leaderboard-styles')) {
    return;
  }

  const style = document.createElement('style');
  style.id = 'sdq-leaderboard-styles';
  style.textContent = `
    .sdq-leaderboard {
      position: fixed;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: var(--sdq-bg-overlay);
      z-index: 30;
    }
    /* Author display:flex otherwise wins over the UA [hidden] rule. */
    .sdq-leaderboard[hidden] {
      display: none !important;
    }
    .sdq-leaderboard__card {
      width: min(640px, 100%);
      background: var(--sdq-bg-elevated);
      border: 1px solid var(--sdq-border);
      border-radius: var(--sdq-radius-lg);
      padding: 20px 22px 24px;
      color: var(--sdq-text);
      font-family: var(--sdq-font);
    }
    .sdq-leaderboard__header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-bottom: 16px;
    }
    .sdq-leaderboard__title {
      margin: 0;
      font: 700 22px/1.2 var(--g-font-body);
    }
    .sdq-leaderboard__close {
      border: 1px solid var(--g-line-rune);
      background: var(--g-stone);
      color: var(--g-bone);
      border-radius: var(--g-r-ctl);
      min-height: var(--g-touch);
      padding: 0 14px;
      cursor: pointer;
      font: 700 15px var(--g-font-body);
    }
    .sdq-leaderboard__close:hover { border-color: var(--g-arcane-hi); background: var(--g-stone-hi); }
    .sdq-leaderboard__table td:nth-child(n+3) { font-family: var(--g-font-mono); font-variant-numeric: tabular-nums; }
    .sdq-leaderboard__table {
      width: 100%;
      border-collapse: collapse;
      font-size: 14px;
    }
    .sdq-leaderboard__table th,
    .sdq-leaderboard__table td {
      padding: 8px 10px;
      border-bottom: 1px solid var(--sdq-border);
      text-align: left;
    }
    .sdq-leaderboard__tabs { display: flex; gap: 4px; margin: 0 0 12px; border-bottom: 1px solid var(--g-line-iron); }
    .sdq-leaderboard__tabs[hidden] { display: none; }
    .sdq-leaderboard__tab {
      min-height: var(--g-touch); padding: 0 14px; border: 0; border-bottom: 2px solid transparent; background: none;
      color: var(--g-ash); font: 700 15px var(--g-font-body); cursor: pointer;
    }
    .sdq-leaderboard__tab[aria-selected="true"] { color: var(--g-bone); border-bottom-color: var(--g-arcane); }
    .sdq-leaderboard__note { margin: 0 0 12px; font-size: 14px; color: var(--g-ash); }
    .sdq-leaderboard__note[hidden] { display: none; }
    .sdq-leaderboard__card { max-height: calc(100dvh - 32px); overflow-y: auto; }
    .sdq-leaderboard__empty {
      color: var(--sdq-text-muted);
      font-size: 14px;
      margin: 0;
    }
  `;
  root.append(style);
}

export function mountLeaderboardPanel(
  container: HTMLElement,
  options: LeaderboardPanelOptions = {},
): LeaderboardPanel {
  injectLeaderboardStyles(document.head);

  const overlay = document.createElement('div');
  overlay.className = 'sdq-leaderboard';
  overlay.setAttribute('data-testid', 'leaderboard-panel');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.hidden = true;

  const card = document.createElement('div');
  card.className = 'sdq-leaderboard__card';

  const header = document.createElement('div');
  header.className = 'sdq-leaderboard__header';

  const title = document.createElement('h2');
  title.className = 'sdq-leaderboard__title';

  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'sdq-leaderboard__close';
  closeButton.setAttribute('data-testid', 'leaderboard-close');
  closeButton.textContent = t('leaderboard.close');

  header.append(title, closeButton);

  const tabs = document.createElement('div');
  tabs.className = 'sdq-leaderboard__tabs';
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('data-testid', 'leaderboard-tabs');
  tabs.hidden = true;
  const tab = (season: LeaderboardSeason): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sdq-leaderboard__tab';
    b.setAttribute('role', 'tab');
    b.setAttribute('data-testid', `leaderboard-tab-${season}`);
    b.addEventListener('click', () => {
      if (current && current.season !== season) void load({ ...current, season });
    });
    return b;
  };
  const tabV2 = tab('v2');
  const tabLegacy = tab('legacy');
  tabs.append(tabV2, tabLegacy);

  const note = document.createElement('p');
  note.className = 'sdq-leaderboard__note';
  note.setAttribute('data-testid', 'leaderboard-note');
  note.hidden = true;

  const body = document.createElement('div');
  body.setAttribute('data-testid', 'leaderboard-body');
  body.setAttribute('role', 'tabpanel');

  card.append(header, tabs, note, body);
  overlay.append(card);
  container.append(overlay);

  let returnFocus: HTMLElement | null = null;

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && !overlay.hidden) {
      event.preventDefault();
      hide();
    }
  };

  const hide = (): void => {
    const wasOpen = !overlay.hidden;
    overlay.hidden = true;
    body.replaceChildren();
    current = null;
    document.removeEventListener('keydown', onKeyDown);
    if (wasOpen && returnFocus?.isConnected) {
      returnFocus.focus();
    }
    returnFocus = null;
  };

  closeButton.addEventListener('click', hide);

  const emptyMessage = (text: string): HTMLElement => {
    const empty = document.createElement('p');
    empty.className = 'sdq-leaderboard__empty';
    empty.textContent = text;
    return empty;
  };

  let current: { problemId: string; archived: boolean; season: LeaderboardSeason } | null = null;
  let request = 0;

  const show = async (problemId: string, problemTitle: string, opts: LeaderboardShowOptions = {}): Promise<void> => {
    title.textContent = tReplace('leaderboard.title', { title: problemTitle });
    if (overlay.hidden) {
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      document.addEventListener('keydown', onKeyDown);
    }
    overlay.hidden = false;
    closeButton.focus();
    const archived = opts.archived === true;
    await load({ problemId, archived, season: archived ? 'legacy' : (opts.season ?? 'v2') });
  };

  const load = async (next: { problemId: string; archived: boolean; season: LeaderboardSeason }): Promise<void> => {
    current = next;
    const mine = ++request;
    tabs.hidden = next.archived;
    tabs.setAttribute('aria-label', t('board.rank.tabs'));
    tabV2.textContent = t('board.rank.v2');
    tabLegacy.textContent = t('board.rank.legacy');
    tabV2.setAttribute('aria-selected', String(next.season === 'v2'));
    tabLegacy.setAttribute('aria-selected', String(next.season === 'legacy'));
    const frozenNote = next.archived ? t('board.rank.archived') : next.season === 'legacy' ? t('board.rank.frozen') : '';
    note.hidden = !frozenNote;
    note.textContent = frozenNote;
    body.dataset.season = next.season;
    body.textContent = t('leaderboard.loading');

    if (!options.fetchLeaderboard) {
      body.replaceChildren(emptyMessage(t('leaderboard.unavailable')));
      return;
    }

    try {
      const response = await options.fetchLeaderboard(next.problemId, next.season);
      if (mine !== request) return;
      body.replaceChildren();

      if (response.entries.length === 0) {
        body.append(emptyMessage(next.season === 'legacy' || response.frozen ? t('board.rank.emptyFrozen') : t('leaderboard.empty')));
        return;
      }

      const table = document.createElement('table');
      table.className = 'sdq-leaderboard__table';
      const head = document.createElement('thead');
      const headRow = document.createElement('tr');
      for (const label of ['#', t('leaderboard.colPlayer'), t('leaderboard.colTime'), t('leaderboard.colScore')]) {
        const th = document.createElement('th');
        th.textContent = label;
        headRow.append(th);
      }
      head.append(headRow);
      table.append(head);

      const tbody = document.createElement('tbody');
      response.entries.forEach((entry, index) => {
        const row = document.createElement('tr');
        for (const value of [String(index + 1), entry.playerNickname, formatElapsedMs(entry.elapsedMs), String(entry.score)]) {
          const cell = document.createElement('td');
          cell.textContent = value;
          row.append(cell);
        }
        tbody.append(row);
      });

      table.append(tbody);
      body.append(table);
    } catch {
      if (mine === request) body.replaceChildren(emptyMessage(t('leaderboard.failed')));
    }
  };

  return { root: overlay, show, hide };
}
