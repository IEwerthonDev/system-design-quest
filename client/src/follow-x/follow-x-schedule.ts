import {
  FOLLOW_X_DELAY_MS,
  FOLLOW_X_SHARED_DELAY_MS,
  markFollowXShown,
  shouldShowFollowX,
  type FollowXReason,
} from './follow-x-rule';

/** O que o e2e lê em `__GAME_STATE__.followX`. */
export interface FollowXState {
  open: boolean;
  reason: FollowXReason | 'waiting' | 'busy' | 'closed' | 'follow-clicked' | 'disabled';
}

export interface FollowXEnv {
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined;
  /** Relógio injetável: nada de `Date.now` direto na regra. */
  now: () => Date;
  every: (fn: () => void, ms: number) => () => void;
  /** Está na página compartilhada (`/play?d=`)? Lido a cada volta: a rota pode mudar. */
  isShared: () => boolean;
  /** Outro modal/aviso, tour aberto, onda do Ultimato, luta do chefe, arraste em andamento… */
  isBusy: () => boolean;
  /** Abre o modal; resolve quando ele fecha (com `followed` se clicou em Seguir). */
  open: () => Promise<{ followed: boolean }>;
  publish: (state: FollowXState) => void;
}

/**
 * Decide quando mostrar o convite: 4 s depois de carregar (8 s depois de chegar na página compartilhada), com a
 * pessoa livre. Ocupado = espera e reavalia a cada segundo; só conta como mostrado quando abre de verdade.
 */
export function scheduleFollowX(env: FollowXEnv): () => void {
  const startedAt = env.now().getTime();
  let sharedSince: number | null = env.isShared() ? startedAt : null;
  let stopTimer: (() => void) | null = null;
  let done = false;
  const stop = (): void => {
    done = true;
    stopTimer?.();
    stopTimer = null;
  };
  const tick = (): void => {
    if (done) return;
    const now = env.now();
    const decision = shouldShowFollowX(env.storage, now);
    if (!decision.show) {
      env.publish({ open: false, reason: decision.reason });
      stop();
      return;
    }
    const t = now.getTime();
    if (env.isShared()) sharedSince ??= t;
    const due = sharedSince !== null ? sharedSince + FOLLOW_X_SHARED_DELAY_MS : startedAt + FOLLOW_X_DELAY_MS;
    if (t < due) {
      env.publish({ open: false, reason: 'waiting' });
      return;
    }
    if (env.isBusy()) {
      env.publish({ open: false, reason: 'busy' });
      return;
    }
    stop();
    if (!markFollowXShown(env.storage, now)) {
      env.publish({ open: false, reason: 'storage-unavailable' });
      return;
    }
    env.publish({ open: true, reason: decision.reason });
    env.open().then(
      ({ followed }) => env.publish({ open: false, reason: followed ? 'follow-clicked' : 'closed' }),
      () => env.publish({ open: false, reason: 'closed' }),
    );
  };
  env.publish({ open: false, reason: 'waiting' });
  stopTimer = env.every(tick, 500);
  return stop;
}
