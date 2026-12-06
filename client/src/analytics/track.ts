export type AnalyticsProps = Record<string, string | number | boolean | null | undefined>;

export type TrackFn = (name: string, props?: AnalyticsProps) => void;
type VaQueue = (kind: 'event', payload: { name: string; data?: AnalyticsProps }) => void;

let overrideTrack: TrackFn | null = null;

/**
 * Evento customizado só existe no plano Pro da Vercel; no Hobby fica desligado para não gastar a cota
 * de 50 mil eventos (só pageview conta). Ligue com VITE_ANALYTICS_CUSTOM_EVENTS=true depois do upgrade.
 */
let customEvents = import.meta.env?.VITE_ANALYTICS_CUSTOM_EVENTS === 'true';

export function setCustomEventsEnabled(enabled: boolean): void {
  customEvents = enabled;
}

/** Test/bootstrap hook to replace the underlying analytics emitter. */
export function setTrackImplementation(fn: TrackFn | null): void {
  overrideTrack = fn;
}

/**
 * Emit a named Web Analytics event.
 * No-ops when analytics is unavailable (ANALYTICS-01).
 */
export function track(name: string, props?: AnalyticsProps): void {
  try {
    if (overrideTrack) {
      overrideTrack(name, props);
      return;
    }

    if (!customEvents) {
      return;
    }
    const win = typeof window !== 'undefined' ? (window as Window & { va?: VaQueue }) : undefined;
    if (typeof win?.va === 'function') {
      win.va('event', { name, data: props });
    }
  } catch {
    // never break UX
  }
}

export interface AbandonTrackingOptions {
  getProblemId: () => string;
  getPhase: () => string | null | undefined;
  hasReachedResult: () => boolean;
  trackFn?: TrackFn;
  target?: Window | EventTarget;
}

/**
 * Emit `abandon` once on pagehide when the player leaves before result.
 * Returns an unsubscribe function.
 */
export function bindAbandonTracking(options: AbandonTrackingOptions): () => void {
  const target = options.target ?? (typeof window !== 'undefined' ? window : null);
  if (!target || typeof target.addEventListener !== 'function') {
    return () => undefined;
  }

  let emitted = false;
  const emit = (): void => {
    if (emitted || options.hasReachedResult()) {
      return;
    }
    const phase = options.getPhase();
    if (!phase || phase === 'briefing' || phase === 'result') {
      return;
    }
    emitted = true;
    const emitTrack = options.trackFn ?? track;
    emitTrack('abandon', {
      problemId: options.getProblemId(),
      phase,
    });
  };

  target.addEventListener('pagehide', emit);
  return () => {
    target.removeEventListener('pagehide', emit);
  };
}
