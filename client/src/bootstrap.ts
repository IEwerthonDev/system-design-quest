import { mountPhaseNavigation } from './session/phase-navigation';
import { setCanvasInteractive } from './ui/canvas-interactivity';
import { loadPreferences, type UserPreferences } from './storage/preferences';
import { getProblem, type ArchitectureGraph, type DesignSessionStatus } from '@sdq/shared';
import { fetchLeaderboard } from './leaderboard/leaderboard-api';
import { mountProblemLibrary, type LibrarySelection } from './ui/problem-library';
import { mountSessionsDashboard } from './ui/sessions-dashboard';
import { clearShareHash, inspectShareHash } from './share/codec';
import { showAppNotice } from './ui/app-notice';
import { isKnownAppPath, mountNotFound } from './ui/not-found';
import { t } from './i18n/t';
import { clearDraft, loadDraft } from './session/draft';
import { sharedPayloadToDesignSession } from './share/share-design';
import { shouldShowIntro } from './storage/intro';
import { mountLanding } from './ui/landing';
import { startGoogleLogin } from './auth/auth-api';

export interface BootstrapOptions {
  storage?: Storage;
  /** Injectable location for share-hash bootstrap (tests). */
  location?: Location;
  history?: Pick<History, 'replaceState'>;
}

let optionsStorage: Storage | undefined;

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

function showLanding(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
  preferences: UserPreferences,
  history: Pick<History, 'replaceState'> | undefined,
): void {
  setCanvasInteractive(blueprintHost, false);
  const landing = mountLanding(container, {
    storage: optionsStorage,
    onPlayGuest: () => {
      history?.replaceState(null, '', '/');
      landing.destroy();
      clearAppUi(container, blueprintHost);
      showLibrary(container, blueprintHost, preferences);
    },
    onSignIn: () => startGoogleLogin(),
  });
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
  if (loc && !isKnownAppPath(loc.pathname)) {
    setCanvasInteractive(blueprintHost, false);
    mountNotFound(container, () => {
      history?.replaceState(null, '', '/');
      clearAppUi(container, blueprintHost);
      showLibrary(container, blueprintHost, preferences);
    });
    return;
  }
  const inspection = loc ? inspectShareHash(loc.hash) : { status: 'none' as const };
  if (inspection.status === 'none' || !loc) {
    const storageForIntro = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    if (loc && shouldShowIntro({ search: loc.search, hash: loc.hash, storage: storageForIntro })) {
      showLanding(container, blueprintHost, preferences, history);
      return;
    }
    showLibrary(container, blueprintHost, preferences);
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
