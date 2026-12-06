/** The player's napkin numbers per mission (F2): shown next to the mission load on the canvas. */
export const ESTIMATES_KEY_PREFIX = 'sdq-estimates:';

function store(storage?: Storage): Storage | null {
  if (storage) return storage;
  return typeof localStorage === 'undefined' ? null : localStorage;
}

export function loadEstimates(problemId: string, storage?: Storage): Record<string, number> {
  try {
    const raw = store(storage)?.getItem(`${ESTIMATES_KEY_PREFIX}${problemId}`);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'number' && Number.isFinite(value) && id.length <= 40) out[id] = value;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveEstimates(problemId: string, values: Record<string, number>, storage?: Storage): void {
  try {
    store(storage)?.setItem(`${ESTIMATES_KEY_PREFIX}${problemId}`, JSON.stringify(values));
  } catch {
    /* storage full or blocked: the canvas just shows no guess */
  }
}
