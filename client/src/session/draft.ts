import { getProblem, normalizeCanvasNotes, normalizeGraph, parseGameMode, type ArchitectureGraph, type CanvasNote } from '@sdq/shared';
import { isValidSharedGraph } from '../share/codec';
import type { GameMode, GamePhase } from '../test-hook';
import { getElapsedMs, type Session, type SessionRequirements } from './session-store';

import { DRAFT_STORAGE_KEY } from '../storage/keys';
export { DRAFT_STORAGE_KEY };
export const DRAFT_DEBOUNCE_MS = 800;

const DRAFT_PHASES = new Set<GamePhase>(['requirements', 'canvas']);
const DRAFT_MODES = new Set<GameMode>(['study', 'interview', 'sandbox']);

export interface SessionDraft {
  v: 1;
  sessionId: string;
  problemId: string;
  mode: GameMode;
  phase: GamePhase;
  requirements: SessionRequirements;
  graph: ArchitectureGraph;
  /** Notas do canvas (AD-126); rascunho antigo não tem. */
  notes?: CanvasNote[];
  elapsedMs: number;
  savedAt: number;
}

function resolveStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  return typeof localStorage === 'undefined' ? null : localStorage;
}

export function hasUnsavedWork(session: Session | null): boolean {
  if (!session || !DRAFT_PHASES.has(session.phase)) {
    return false;
  }
  return (
    session.graph.nodes.length > 0 ||
    (session.notes?.length ?? 0) > 0 ||
    session.requirements.functional.length > 0 ||
    session.requirements.nonFunctional.length > 0
  );
}

export function buildDraft(session: Session, now: () => number = Date.now): SessionDraft | null {
  if (!DRAFT_MODES.has(session.mode) || !hasUnsavedWork(session)) {
    return null;
  }
  return {
    v: 1,
    sessionId: session.id,
    problemId: session.problemId,
    mode: session.mode,
    phase: session.phase,
    requirements: {
      functional: [...session.requirements.functional],
      nonFunctional: [...session.requirements.nonFunctional],
    },
    graph: JSON.parse(JSON.stringify(session.graph)) as ArchitectureGraph,
    ...(session.notes?.length ? { notes: JSON.parse(JSON.stringify(session.notes)) as CanvasNote[] } : {}),
    elapsedMs: getElapsedMs(session, now),
    savedAt: now(),
  };
}

/** Grava o rascunho; false quando não há armazenamento ou ele recusa (cota cheia, modo privado). */
export function saveDraft(draft: SessionDraft, storage?: Storage): boolean {
  try {
    const store = resolveStorage(storage);
    if (!store) return false;
    store.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(storage?: Storage): void {
  try {
    resolveStorage(storage)?.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    return;
  }
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

export function loadDraft(storage?: Storage): SessionDraft | null {
  let raw: string | null = null;
  try {
    raw = resolveStorage(storage)?.getItem(DRAFT_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SessionDraft>;
    const mode = parseGameMode(parsed.mode);
    const valid =
      parsed.v === 1 &&
      typeof parsed.sessionId === 'string' &&
      typeof parsed.problemId === 'string' &&
      !!getProblem(parsed.problemId) &&
      mode !== null &&
      DRAFT_PHASES.has(parsed.phase as GamePhase) &&
      isStringList(parsed.requirements?.functional) &&
      isStringList(parsed.requirements?.nonFunctional) &&
      isValidSharedGraph(parsed.graph) &&
      Number.isFinite(parsed.elapsedMs) &&
      Number.isFinite(parsed.savedAt);
    if (!valid) {
      clearDraft(storage);
      return null;
    }
    const draft = parsed as SessionDraft;
    const graph = normalizeGraph(draft.graph);
    const notes = normalizeCanvasNotes(draft.notes, graph);
    const { notes: _raw, ...rest } = draft;
    return { ...rest, mode, graph, ...(notes.length ? { notes } : {}) };
  } catch {
    clearDraft(storage);
    return null;
  }
}

export interface DraftAutosaveOptions {
  getSession: () => Session | null;
  subscribe: (listener: () => void) => () => void;
  isActive: () => boolean;
  storage?: Storage;
  debounceMs?: number;
  now?: () => number;
  target?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
}

export interface DraftAutosave {
  flush(): void;
  dispose(): void;
}

/**
 * Debounced local draft of the active session. Before unload it writes what is pending and asks for
 * confirmation only when that work could not be kept: the latest write failed or the session has work
 * that this mode does not keep as a draft. Reaching the result phase removes the draft of that session.
 */
export function bindDraftAutosave(options: DraftAutosaveOptions): DraftAutosave {
  const debounceMs = options.debounceMs ?? DRAFT_DEBOUNCE_MS;
  const now = options.now ?? Date.now;
  const target = options.target ?? window;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;
  /** The work on screen is kept in storage as of the latest write. */
  let kept = true;

  const write = (): void => {
    timer = null;
    if (disposed || !options.isActive()) return;
    const session = options.getSession();
    if (!session) return;
    const draft = buildDraft(session, now);
    if (draft) {
      kept = saveDraft(draft, options.storage);
      return;
    }
    kept = !hasUnsavedWork(session);
    if (session.phase === 'result' && loadDraft(options.storage)?.sessionId === session.id) {
      clearDraft(options.storage);
    }
  };

  const schedule = (): void => {
    if (disposed) return;
    if (!options.isActive()) {
      dispose();
      return;
    }
    if (timer) clearTimeout(timer);
    timer = setTimeout(write, debounceMs);
  };

  let unsubscribe: () => void = () => undefined;

  const onBeforeUnload = (event: BeforeUnloadEvent): void => {
    if (disposed || !options.isActive()) return;
    if (timer) clearTimeout(timer);
    write();
    if (!kept && hasUnsavedWork(options.getSession())) {
      event.preventDefault();
      event.returnValue = '';
    }
  };
  function dispose(): void {
    if (disposed) return;
    if (timer) {
      clearTimeout(timer);
      write();
    }
    disposed = true;
    unsubscribe();
    target.removeEventListener('beforeunload', onBeforeUnload as EventListener);
  }

  unsubscribe = options.subscribe(schedule);
  target.addEventListener('beforeunload', onBeforeUnload as EventListener);

  return {
    flush: () => {
      if (timer) {
        clearTimeout(timer);
        write();
      }
    },
    dispose,
  };
}
