import type { ArchitectureGraph, RunCommand, RunMode, RulesetId } from '@sdq/shared';

export const ROGUE_STORAGE_KEY = 'sdq-rogue-run';

/** What a run needs to come back after a reload: the command log (the truth) and the drawing in progress. */
export interface StoredRun {
  v: 1;
  rules: RulesetId;
  seed: number;
  mode: RunMode;
  dailyDate: string | null;
  commands: RunCommand[];
  /** The drawing being built for the next wave; null = start from the last sealed one. */
  draft: ArchitectureGraph | null;
  /** Game second the live wave had reached (a reload resumes there, paused). */
  clock?: number;
  /** Wave speed the player picked; kept for the whole run. */
  speed?: WaveSpeed;
}

export type WaveSpeed = 'normal' | 'fast';

function resolve(storage?: Storage): Storage | null {
  if (storage) return storage;
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function isGraph(value: unknown): value is ArchitectureGraph {
  const g = value as ArchitectureGraph | null;
  return !!g && typeof g === 'object' && Array.isArray(g.nodes) && Array.isArray(g.edges);
}

export function loadStoredRun(storage?: Storage): StoredRun | null {
  try {
    const raw = resolve(storage)?.getItem(ROGUE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredRun>;
    if (
      parsed?.v !== 1 ||
      typeof parsed.rules !== 'string' ||
      typeof parsed.seed !== 'number' ||
      (parsed.mode !== 'daily' && parsed.mode !== 'free') ||
      !Array.isArray(parsed.commands)
    ) {
      return null;
    }
    return {
      v: 1,
      rules: parsed.rules,
      seed: parsed.seed,
      mode: parsed.mode,
      dailyDate: typeof parsed.dailyDate === 'string' ? parsed.dailyDate : null,
      commands: parsed.commands,
      draft: isGraph(parsed.draft) ? parsed.draft : null,
      ...(typeof parsed.clock === 'number' && Number.isFinite(parsed.clock) && parsed.clock >= 0 ? { clock: parsed.clock } : {}),
      ...(parsed.speed === 'fast' || parsed.speed === 'normal' ? { speed: parsed.speed } : {}),
    };
  } catch {
    return null;
  }
}

export function saveStoredRun(run: StoredRun, storage?: Storage): void {
  try {
    resolve(storage)?.setItem(ROGUE_STORAGE_KEY, JSON.stringify(run));
  } catch {
    /* quota or private mode: the run still plays, it just will not survive a reload */
  }
}

export function clearStoredRun(storage?: Storage): void {
  try {
    resolve(storage)?.removeItem(ROGUE_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
