import type { Difficulty, Problem } from '@sdq/shared';

const DIFFICULTY_ORDER: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };

/** Track order: difficulty first, then orderInTrack. Sandbox problems never appear here. */
export function trackOrder(problems: readonly Problem[]): Problem[] {
  return [...problems].sort(
    (a, b) =>
      DIFFICULTY_ORDER[a.difficulty] - DIFFICULTY_ORDER[b.difficulty] ||
      (a.orderInTrack ?? 0) - (b.orderInTrack ?? 0),
  );
}

/**
 * "Próxima missão" / "Continue de onde parou": the first not-completed quest in track order,
 * skipping `currentId`; when everything is done, the quest after the current one.
 */
export function nextQuest(
  problems: readonly Problem[],
  completedIds: ReadonlySet<string>,
  currentId: string | null = null,
): Problem | null {
  const ordered = trackOrder(problems);
  const pending = ordered.find((p) => p.id !== currentId && !completedIds.has(p.id));
  if (pending) return pending;
  if (!currentId) return ordered[0] ?? null;
  const i = ordered.findIndex((p) => p.id === currentId);
  return i >= 0 ? (ordered[(i + 1) % ordered.length] ?? null) : null;
}
