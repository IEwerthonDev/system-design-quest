import { mountPhaseNavigation } from './session/phase-navigation';
import { setCanvasInteractive } from './ui/canvas-interactivity';
import { loadPreferences, type UserPreferences } from './storage/preferences';
import { getProblem, isArchivedProblemId, SANDBOX_PROBLEM_ID, type ArchitectureGraph, type DesignSessionStatus } from '@sdq/shared';
import { fetchLeaderboard } from './leaderboard/leaderboard-api';
import { mountProblemLibrary, type LibrarySelection } from './ui/problem-library';
import { mountSessionsDashboard } from './ui/sessions-dashboard';
import { clearShareHash, inspectShareHash } from './share/codec';
import { showAppNotice } from './ui/app-notice';
import { isKnownAppPath, mountNotFound } from './ui/not-found';
import { t } from './i18n/t';
import { clearDraft, loadDraft } from './session/draft';
import { sharedPayloadToDesignSession } from './share/share-design';
import { PLAY_PATH, SANDBOX_PATH } from './routing/routes';

export interface BootstrapOptions {
  storage?: Storage;
  /** Injectable location for share-hash bootstrap (tests). */
  location?: Location;
  history?: Pick<History, 'replaceState'>;
}

let optionsStorage: Storage | undefined;
let optionsHistory: Pick<History, 'replaceState'> | undefined;
let optionsLocation: Pick<Location, 'pathname' | 'search' | 'hash'> | undefined;

/** A URL acompanha a tela do jogo sem empilhar histórico: Quadro = /play, Laboratório = /play/sandbox. */
function syncPlayUrl(path: string): void {
  const loc = optionsLocation;
  if (!loc || !optionsHistory || loc.pathname === path) return;
  optionsHistory.replaceState(null, '', `${path}${loc.search ?? ''}`);
}

/** Clear UI chrome without destroying the blueprint host. */
export function clearAppUi(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
): void {
  (window as Window & { __BLUEPRINT__?: { setShortcutsEnabled(enabled: boolean): void } })
    .__BLUEPRINT__?.setShortcutsEnabled(false);
  for (const child of [...container.children]) {
    if (child !== blueprintHost) {
      child.remove();
    }
  }
  if (blueprintHost && !container.contains(blueprintHost)) {
    container.prepend(blueprintHost);
  }
  setCanvasInteractive(blueprintHost, false);
}

function startGame(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
  preferences: UserPreferences,
  selection: LibrarySelection,
): void {
  syncPlayUrl(selection.mode === 'sandbox' && !selection.incident ? SANDBOX_PATH : PLAY_PATH);
  const notice = (): void => {
    if (selection.notice) showAppNotice(container, selection.notice, { testId: 'lab-notice', closeLabel: t('notice.close'), timeoutMs: 8000 });
  };
  if (selection.graph) {
    const record = { ...sharedPayloadToDesignSession({ v: 1, problemId: SANDBOX_PROBLEM_ID, graph: selection.graph }), mode: 'sandbox' as const };
    mountPhaseNavigation(container, {
      canvas: blueprintHost,
      problemId: SANDBOX_PROBLEM_ID,
      mode: 'sandbox',
      designSession: record,
      experienceLevel: preferences.experienceLevel,
      storage: optionsStorage,
      onExitToLibrary: () => returnHome(container, blueprintHost, preferences),
      onStartProblem: (id, nextMode) => restartWith(container, blueprintHost, preferences, id, nextMode),
      onOpenSessions: (status) => {
        clearAppUi(container, blueprintHost);
        showSessionsDashboard(container, blueprintHost, preferences, status);
      },
    });
    notice();
    return;
  }
  mountPhaseNavigation(container, {
    canvas: blueprintHost,
    problemId: selection.problemId,
    mode: selection.mode,
    guidedMode: selection.guided === true,
    startIncident: selection.incident === true,
    experienceLevel: preferences.experienceLevel,
    storage: optionsStorage,
    onExitToLibrary: () => returnHome(container, blueprintHost, preferences),
    onStartProblem: (id, nextMode) => restartWith(container, blueprintHost, preferences, id, nextMode),
    onOpenSessions: (status) => {
      clearAppUi(container, blueprintHost);
      showSessionsDashboard(container, blueprintHost, preferences, status);
    },
  });
  notice();
}

function startSharedDesign(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
  preferences: UserPreferences,
  problemId: string,
  graph: ArchitectureGraph,
): void {
  const record = sharedPayloadToDesignSession({ v: 1, problemId, graph });
  mountPhaseNavigation(container, {
    canvas: blueprintHost,
    problemId,
    mode: 'study',
    designSession: record,
    experienceLevel: preferences.experienceLevel,
    storage: optionsStorage,
    onExitToLibrary: () => returnHome(container, blueprintHost, preferences),
    onStartProblem: (id, nextMode) => restartWith(container, blueprintHost, preferences, id, nextMode),
    onOpenSessions: (status) => {
      clearAppUi(container, blueprintHost);
      showSessionsDashboard(container, blueprintHost, preferences, status);
    },
  });
}

function restartWith(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
  preferences: UserPreferences,
  problemId: string,
  mode: LibrarySelection['mode'],
): void {
  clearAppUi(container, blueprintHost);
  startGame(container, blueprintHost, preferences, { problemId, mode });
}

function returnHome(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
  preferences: UserPreferences,
): void {
  if (typeof window !== 'undefined') {
    clearShareHash(window.location, window.history);
  }
  clearAppUi(container, blueprintHost);
  showLibrary(container, blueprintHost, preferences);
}

function showSessionsDashboard(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
  preferences: UserPreferences,
  initialFilter?: DesignSessionStatus,
): void {
  mountSessionsDashboard(container, {
    storage: optionsStorage,
    initialFilter,
    onBack: () => {
      clearAppUi(container, blueprintHost);
      showLibrary(container, blueprintHost, preferences);
    },
    onOpenSession: (record) => {
      clearAppUi(container, blueprintHost);
      if (isArchivedProblemId(record.problemId)) {
        startGame(container, blueprintHost, preferences, {
          problemId: SANDBOX_PROBLEM_ID,
          mode: 'sandbox',
          graph: record.graph,
          notice: t('board.archive.labNotice'),
        });
        return;
      }
      mountPhaseNavigation(container, {
        canvas: blueprintHost,
        problemId: record.problemId,
        mode: record.mode ?? 'study',
        designSession: record,
        experienceLevel: preferences.experienceLevel,
        storage: optionsStorage,
        onExitToLibrary: () => returnHome(container, blueprintHost, preferences),
        onStartProblem: (id, nextMode) => restartWith(container, blueprintHost, preferences, id, nextMode),
        onOpenSessions: (status) => {
          clearAppUi(container, blueprintHost);
          showSessionsDashboard(container, blueprintHost, preferences, status);
        },
      });
    },
  });
}

function showLibrary(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
  preferences: UserPreferences,
): void {
  setCanvasInteractive(blueprintHost, false);
  syncPlayUrl(PLAY_PATH);
  mountProblemLibrary(
    container,
    {
      onSelect: (selection) => {
        clearAppUi(container, blueprintHost);
        startGame(container, blueprintHost, preferences, selection);
      },
      onOpenSessions: () => {
        clearAppUi(container, blueprintHost);
        showSessionsDashboard(container, blueprintHost, preferences);
      },
      getLocalDraft: () => loadDraft(optionsStorage),
      onResumeDraft: () => {
        const draft = loadDraft(optionsStorage);
        if (!draft) {
          return;
        }
        clearAppUi(container, blueprintHost);
        if (isArchivedProblemId(draft.problemId)) {
          startGame(container, blueprintHost, preferences, {
            problemId: SANDBOX_PROBLEM_ID,
            mode: 'sandbox',
            graph: draft.graph,
            notice: t('board.archive.labNotice'),
          });
          return;
        }
        mountPhaseNavigation(container, {
          canvas: blueprintHost,
          problemId: draft.problemId,
          mode: draft.mode,
          draft,
          experienceLevel: preferences.experienceLevel,
          storage: optionsStorage,
          onExitToLibrary: () => returnHome(container, blueprintHost, preferences),
          onStartProblem: (id, nextMode) => restartWith(container, blueprintHost, preferences, id, nextMode),
          onOpenSessions: (status) => {
            clearAppUi(container, blueprintHost);
            showSessionsDashboard(container, blueprintHost, preferences, status);
          },
        });
      },
      onDiscardDraft: () => clearDraft(optionsStorage),
      onContinueSession: (record) => {
        clearAppUi(container, blueprintHost);
        mountPhaseNavigation(container, {
          canvas: blueprintHost,
          problemId: record.problemId,
          mode: record.mode ?? 'study',
          designSession: record,
          experienceLevel: preferences.experienceLevel,
          storage: optionsStorage,
          onExitToLibrary: () => returnHome(container, blueprintHost, preferences),
          onStartProblem: (id, nextMode) => restartWith(container, blueprintHost, preferences, id, nextMode),
          onOpenSessions: (status) => {
            clearAppUi(container, blueprintHost);
            showSessionsDashboard(container, blueprintHost, preferences, status);
          },
        });
      },
      fetchLeaderboard,
    },
    optionsStorage,
  );
}

export function bootstrapApp(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
  options: BootstrapOptions = {},
): void {
  const { storage } = options;
  optionsStorage = storage;
  const preferences = loadPreferences(storage);
  const loc = options.location ?? (typeof window !== 'undefined' ? window.location : undefined);
  const history = options.history ?? (typeof window !== 'undefined' ? window.history : undefined);
  optionsHistory = history;
  optionsLocation = loc;
  if (loc && !isKnownAppPath(loc.pathname)) {
    setCanvasInteractive(blueprintHost, false);
    mountNotFound(container, () => {
      history?.replaceState(null, '', PLAY_PATH);
      clearAppUi(container, blueprintHost);
      showLibrary(container, blueprintHost, preferences);
    });
    return;
  }
  const inspection = loc ? inspectShareHash(loc.hash) : { status: 'none' as const };
  if (inspection.status === 'none' || !loc) {
    if (loc?.pathname === SANDBOX_PATH) {
      startGame(container, blueprintHost, preferences, { problemId: SANDBOX_PROBLEM_ID, mode: 'sandbox' });
      return;
    }
    showLibrary(container, blueprintHost, preferences);
    return;
  }
  if (inspection.status === 'ok' && isArchivedProblemId(inspection.payload.problemId)) {
    clearShareHash(loc, history);
    startGame(container, blueprintHost, preferences, {
      problemId: SANDBOX_PROBLEM_ID,
      mode: 'sandbox',
      graph: inspection.payload.graph,
      notice: t('board.archive.labNotice'),
    });
    return;
  }
  if (inspection.status === 'ok' && getProblem(inspection.payload.problemId)) {
    clearShareHash(loc, history);
    try {
      startSharedDesign(
        container,
        blueprintHost,
        preferences,
        inspection.payload.problemId,
        inspection.payload.graph,
      );
      return;
    } catch {
      clearAppUi(container, blueprintHost);
    }
  }
  clearShareHash(loc, history);
  showLibrary(container, blueprintHost, preferences);
  showAppNotice(container, t('share.invalid'), {
    testId: 'share-invalid-notice',
    closeLabel: t('notice.close'),
    timeoutMs: 8000,
  });
}
