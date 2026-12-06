import type { FxEvent } from './fx-events';

export type FxListener = (event: FxEvent) => void;

export interface FxBus {
  publish(event: FxEvent): void;
  subscribe(listener: FxListener): () => void;
}

/** Synchronous typed emitter. A listener that throws never stops the game code that published. */
export function createFxBus(): FxBus {
  const listeners = new Set<FxListener>();
  return {
    publish(event) {
      for (const listener of [...listeners]) {
        try {
          listener(event);
        } catch (err) {
          if (typeof console !== 'undefined') console.error('[vfx]', err);
        }
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** The app-wide bus: game code publishes, the EffectsDirector listens. With nobody listening it is a no-op. */
export const fxBus: FxBus = createFxBus();

export function publishFx(event: FxEvent): void {
  fxBus.publish(event);
}
