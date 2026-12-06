import { getLocale } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import {
  compareDesigns,
  getProblem,
  isArchivedProblemId,
  localizeProblem,
  resolveCompareWorkload,
  type DesignSessionRecord,
  type DesignSessionStatus,
} from '@sdq/shared';
import { mountCompareView } from './compare-view';
import { fetchMe, startGoogleLogin } from '../auth/auth-api';
import type { AuthMeResponse } from '@sdq/shared';
import { getOrCreateNickname, isGeneratedNickname } from '../storage/nickname';
import {
  SessionsApiError,
  listSessions,
  type ListSessionsQuery,
  type SessionsApiOptions,
} from '../sessions/sessions-api';

export const SESSION_STATUS_LABELS: Record<DesignSessionStatus, string> = {
  approved: 'Aprovadas',
  rejected: 'Reprovadas',
  partial: 'Parcial',
  in_progress: 'Em progresso',
};

const STATUS_TABS: DesignSessionStatus[] = [
  'approved',
  'rejected',
  'partial',
  'in_progress',
];

export interface SessionsDashboardOptions {
  storage?: Storage;
  initialFilter?: DesignSessionStatus;
  listSessionsFn?: (
    query: ListSessionsQuery,
    options?: SessionsApiOptions,
  ) => Promise<DesignSessionRecord[]>;
  getNickname?: () => string;
  onBack?: () => void;
  onOpenSession?: (session: DesignSessionRecord) => void | Promise<void>;
  /** Guest notice (CANVAS-V2 §5): shown only when this resolves to not authenticated. */
  getAuth?: () => Promise<AuthMeResponse>;
  onSignIn?: () => void;
}

const GUEST_NOTICE_DISMISSED = 'sdq-guest-notice-dismissed';

export interface SessionsDashboard {
  root: HTMLElement;
  ready: Promise<void>;
  setFilter(status: DesignSessionStatus): void;
  getFilter(): DesignSessionStatus;
  destroy(): void;
}

function injectStyles(): void {
  if (document.getElementById('sdq-sessions-dashboard-styles')) {
    return;
  }
  const style = document.createElement('style');
  style.id = 'sdq-sessions-dashboard-styles';
  style.textContent = `
    .sdq-sessions {
      position: fixed;
      inset: 0;
      display: flex;
      align-items: flex-start;
      justify-content: center;
      padding: 24px;
      background: var(--sdq-bg-overlay);
      z-index: 20;
      overflow-y: auto;
      font-family: var(--sdq-font);
      color: var(--sdq-text);
    }
    .sdq-sessions__card {
      width: min(840px, 100%);
      background: var(--sdq-bg-elevated);
      border: 1px solid var(--sdq-border);
      border-radius: var(--sdq-radius-lg);
      padding: 24px 26px 28px;
    }
    .sdq-sessions__header {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 8px;
    }
    .sdq-sessions__title {
      margin: 0;
      font: 700 40px/1.05 var(--g-font-display);
      color: var(--sdq-text);
    }
    .sdq-sessions__nickname {
      margin: 4px 0 0;
      font-size: 13px;
      color: var(--sdq-text-muted);
    }
    .sdq-sessions__back {
      border: 1px solid var(--sdq-border);
      background: var(--sdq-bg-surface);
      color: var(--sdq-text-muted);
      border-radius: var(--g-r-ctl);
      min-height: var(--g-touch);
      padding: 0 14px;
      cursor: pointer;
      font: 700 15px var(--g-font-body);
    }
    .sdq-sessions__back:hover {
      color: var(--sdq-text);
      border-color: var(--sdq-border-strong);
    }
    .sdq-sessions__tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 16px 0;
    }
    .sdq-sessions__tab {
      border: 1px solid var(--g-line-rune);
      background: transparent;
      color: var(--g-ash);
      border-radius: var(--g-r-ctl);
      min-height: var(--g-touch);
      padding: 0 14px;
      font: 500 15px var(--g-font-body);
      cursor: pointer;
    }
    .sdq-sessions__tab:hover { border-color: var(--g-arcane-hi); color: var(--g-bone); }
    .sdq-sessions__tab--active {
      background: var(--g-arcane-night);
      border-color: var(--g-arcane);
      color: var(--g-bone);
    }
    .sdq-sessions__list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .sdq-sessions__item {
      border: 1px solid var(--sdq-border);
      background: var(--sdq-bg-surface);
      border-radius: var(--sdq-radius);
      padding: 12px 14px;
      cursor: pointer;
      text-align: left;
      color: inherit;
      font: inherit;
      width: 100%;
    }
    .sdq-sessions__row { display: flex; gap: 8px; align-items: stretch; }
    .sdq-sessions__row > .sdq-sessions__item { flex: 1; min-width: 0; }
    .sdq-sessions__compare {
      flex: none; min-width: var(--g-touch); min-height: var(--g-touch); padding: 0 12px;
      border: 1px solid var(--g-line-rune); background: var(--g-stone); color: var(--g-bone);
      border-radius: var(--g-r-ctl); font: 700 14px var(--g-font-body); cursor: pointer;
    }
    .sdq-sessions__compare:hover { border-color: var(--g-arcane-hi); background: var(--g-stone-hi); }
    .sdq-sessions__item:hover {
      border-color: var(--sdq-accent-border);
    }
    .sdq-sessions__item-title {
      margin: 0 0 4px;
      font-size: 15px;
      font-weight: 600;
      color: var(--sdq-text);
    }
    .sdq-sessions__archive-tag {
      display: inline-block;
      margin-left: 8px;
      padding: 1px 6px;
      vertical-align: 2px;
      font: 600 12px/1.4 var(--g-font-body);
      color: var(--g-dust);
      border: 1px solid var(--g-line-iron);
      border-radius: var(--g-r-badge);
    }
    .sdq-sessions__item-meta {
      margin: 0;
      font-size: 12px;
      color: var(--sdq-text-muted);
    }
    .sdq-sessions__empty {
      margin: 8px 0 0;
      color: var(--sdq-text-muted);
      font-size: 14px;
    }
    .sdq-sessions__guest {
      display: grid; gap: 10px; margin: 0 0 16px; padding: 14px 16px;
      border: 1px solid var(--g-line-rune); border-radius: var(--g-r-panel); background: var(--g-stone);
    }
    .sdq-sessions__guest[hidden] { display: none; }
    .sdq-sessions__guest p { margin: 0; font-size: 15px; line-height: 1.45; color: var(--g-bone); }
    .sdq-sessions__guest-actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .sdq-sessions__error {
      margin: 8px 0 0;
      color: var(--sdq-danger);
      font-size: 14px;
    }
  `;
  document.head.append(style);
}

function problemTitle(problemId: string): string {
  const problem = getProblem(problemId);
  return problem ? localizeProblem(problem, getLocale()).title : problemId;
}

function formatUpdatedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toISOString().slice(0, 10);
}

function statusBadgeLabel(status: DesignSessionStatus): string {
  return t(`sessions.badge.${status}`);
}

export function sessionsErrorMessage(err: unknown, fallbackKey = 'sessions.loadFailed'): string {
  if (err instanceof SessionsApiError && (err.status === 401 || err.status === 403)) {
    return t('error.authRequired');
  }
  return t(fallbackKey);
}

export function mountSessionsDashboard(
  container: HTMLElement,
  options: SessionsDashboardOptions = {},
): SessionsDashboard {
  injectStyles();

  const listSessionsFn = options.listSessionsFn ?? listSessions;
  const getNickname = options.getNickname ?? (() => getOrCreateNickname(options.storage));
  const nickname = getNickname();

  let currentFilter: DesignSessionStatus = options.initialFilter ?? 'approved';
  let sessions: DesignSessionRecord[] = [];

  const root = document.createElement('div');
  root.className = 'sdq-sessions';
  root.setAttribute('data-testid', 'sessions-dashboard');

  const card = document.createElement('div');
  card.className = 'sdq-sessions__card';

  const header = document.createElement('div');
  header.className = 'sdq-sessions__header';

  const heading = document.createElement('div');
  const title = document.createElement('h1');
  title.className = 'sdq-sessions__title';
  title.textContent = t('sessions.title');

  const nickEl = document.createElement('p');
  nickEl.className = 'sdq-sessions__nickname';
  nickEl.setAttribute('data-testid', 'sessions-nickname');
  nickEl.textContent = `${t('sessions.player')}: ${isGeneratedNickname(nickname) ? t('sessions.guest') : nickname}`;

  heading.append(title, nickEl);

  const backButton = document.createElement('button');
  backButton.type = 'button';
  backButton.className = 'sdq-sessions__back';
  backButton.setAttribute('data-testid', 'sessions-back');
  backButton.textContent = t('sessions.back');
  backButton.addEventListener('click', () => {
    options.onBack?.();
  });

  header.append(heading, backButton);

  const tabs = document.createElement('div');
  tabs.className = 'sdq-sessions__tabs';
  tabs.setAttribute('data-testid', 'sessions-tabs');

  const list = document.createElement('div');
  list.className = 'sdq-sessions__list';
  list.setAttribute('data-testid', 'sessions-list');

  const empty = document.createElement('p');
  empty.className = 'sdq-sessions__empty';
  empty.setAttribute('data-testid', 'sessions-empty');
  empty.hidden = true;

  const errorEl = document.createElement('p');
  errorEl.className = 'sdq-sessions__error';
  errorEl.setAttribute('data-testid', 'sessions-error');
  errorEl.hidden = true;

  const guest = document.createElement('section');
  guest.className = 'sdq-sessions__guest';
  guest.setAttribute('data-testid', 'sessions-guest-notice');
  guest.hidden = true;
  const guestText = document.createElement('p');
  const guestActions = document.createElement('div');
  guestActions.className = 'sdq-sessions__guest-actions';
  const guestSignIn = document.createElement('button');
  guestSignIn.type = 'button';
  guestSignIn.className = 'sdq-btn sdq-btn--primary';
  guestSignIn.setAttribute('data-testid', 'sessions-guest-signin');
  guestSignIn.textContent = t('auth.signIn');
  guestSignIn.addEventListener('click', () => (options.onSignIn ?? (() => startGoogleLogin()))());
  const guestLater = document.createElement('button');
  guestLater.type = 'button';
  guestLater.className = 'sdq-btn sdq-btn--ghost';
  guestLater.setAttribute('data-testid', 'sessions-guest-later');
  guestLater.textContent = t('sessions.guestLater');
  guestLater.addEventListener('click', () => {
    guest.hidden = true;
    try {
      (options.storage ?? window.sessionStorage).setItem(GUEST_NOTICE_DISMISSED, '1');
    } catch {
      /* storage blocked */
    }
  });
  guestActions.append(guestSignIn, guestLater);
  guest.append(guestText, guestActions);
  let isGuest = false;
  const dismissed = (): boolean => {
    try {
      return (options.storage ?? window.sessionStorage).getItem(GUEST_NOTICE_DISMISSED) === '1';
    } catch {
      return false;
    }
  };
  const renderGuest = (): void => {
    guest.hidden = !isGuest || sessions.length === 0 || dismissed();
    guestText.textContent = tReplace(sessions.length === 1 ? 'sessions.guestNoticeOne' : 'sessions.guestNotice', { n: sessions.length });
  };

  card.append(header, guest, tabs, list, empty, errorEl);
  root.append(card);
  container.append(root);

  const renderTabs = (): void => {
    tabs.replaceChildren();
    for (const status of STATUS_TABS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `sdq-sessions__tab${
        currentFilter === status ? ' sdq-sessions__tab--active' : ''
      }`;
      button.setAttribute('data-testid', `sessions-tab-${status}`);
      button.textContent = t(`sessions.tab.${status}`);
      button.addEventListener('click', () => {
        currentFilter = status;
        renderTabs();
        renderList();
      });
      tabs.append(button);
    }
  };

  const renderList = (): void => {
    list.replaceChildren();
    const filtered = sessions.filter((session) => session.status === currentFilter);

    if (filtered.length === 0) {
      empty.hidden = false;
      empty.textContent = t('sessions.empty');
      return;
    }

    empty.hidden = true;
    empty.textContent = '';

    for (const session of filtered) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'sdq-sessions__item';
      item.setAttribute('data-testid', `session-card-${session.id}`);

      const itemTitle = document.createElement('h2');
      itemTitle.className = 'sdq-sessions__item-title';
      itemTitle.textContent = problemTitle(session.problemId);
      if (isArchivedProblemId(session.problemId)) {
        const tag = document.createElement('span');
        tag.className = 'sdq-sessions__archive-tag';
        tag.setAttribute('data-testid', `session-archive-${session.id}`);
        tag.textContent = t('board.archive.title');
        itemTitle.append(tag);
        item.setAttribute('aria-label', `${problemTitle(session.problemId)} · ${t('board.archive.title')} · ${t('sessions.archiveOpensLab')}`);
      }

      const meta = document.createElement('p');
      meta.className = 'sdq-sessions__item-meta';
      const parts = [
        statusBadgeLabel(session.status),
        formatUpdatedAt(session.updatedAt),
      ];
      if (session.score !== undefined) {
        parts.push(tReplace('sessions.score', { n: session.score }));
      }
      meta.textContent = parts.join(' · ');

      item.append(itemTitle, meta);
      item.addEventListener('click', () => {
        void options.onOpenSession?.(session);
      });
      const other = sessions
        .filter((x) => x.id !== session.id && x.problemId === session.problemId && x.graph?.nodes?.length)
        .sort((x, y) => y.updatedAt.localeCompare(x.updatedAt))[0];
      if (other && session.graph?.nodes?.length) {
        const row = document.createElement('div');
        row.className = 'sdq-sessions__row';
        const compareBtn = document.createElement('button');
        compareBtn.type = 'button';
        compareBtn.className = 'sdq-sessions__compare';
        compareBtn.setAttribute('data-testid', `session-compare-${session.id}`);
        compareBtn.textContent = t('versions.compare');
        compareBtn.setAttribute('aria-label', `${t('versions.compare')}: ${problemTitle(session.problemId)} · ${formatUpdatedAt(session.updatedAt)}`);
        compareBtn.addEventListener('click', () => {
          const problem = getProblem(session.problemId) ?? undefined;
          const [older, newer] = [other, session].sort((x, y) => x.updatedAt.localeCompare(y.updatedAt)) as [DesignSessionRecord, DesignSessionRecord];
          const locale = getLocale();
          const comparison = compareDesigns(older.graph, newer.graph, {
            workload: resolveCompareWorkload(problem, newer.graph.simulation),
            problem,
            locale,
            judged: { a: older.score, b: newer.score },
          });
          mountCompareView(document.body, {
            comparison,
            a: { name: formatUpdatedAt(older.updatedAt), graph: older.graph },
            b: { name: formatUpdatedAt(newer.updatedAt), graph: newer.graph },
            locale,
            onClose: () => compareBtn.focus(),
          });
        });
        row.append(item, compareBtn);
        list.append(row);
      } else {
        list.append(item);
      }
    }
  };

  const ready = (async () => {
    try {
      sessions = await listSessionsFn({ nickname }, {});
      errorEl.hidden = true;
      errorEl.textContent = '';
    } catch (err) {
      sessions = [];
      errorEl.hidden = false;
      errorEl.textContent = sessionsErrorMessage(err);
    }
    renderTabs();
    renderList();
    renderGuest();
  })();
  const getAuth = options.getAuth ?? (typeof fetch === 'function' ? () => fetchMe() : null);
  void getAuth?.()
    .then((me) => {
      isGuest = !me.authenticated;
      renderGuest();
    })
    .catch(() => undefined);

  renderTabs();
  renderList();

  return {
    root,
    ready,
    setFilter(status) {
      currentFilter = status;
      renderTabs();
      renderList();
    },
    getFilter() {
      return currentFilter;
    },
    destroy() {
      root.remove();
    },
  };
}
