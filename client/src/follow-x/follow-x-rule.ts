/**
 * Regra do convite "me segue no X" (AD-127), pura: no máximo uma vez por dia de calendário (data local do aparelho)
 * e nunca mais depois de a pessoa clicar em Seguir. O relógio e o storage vêm de fora.
 */
export const FOLLOW_X_KEY = 'sdq-follow-x';
export const FOLLOW_X_HANDLE = 'Sr_Ewerth0n';
export const FOLLOW_X_URL = `https://x.com/intent/follow?screen_name=${FOLLOW_X_HANDLE}`;
/** Atraso depois de a página carregar (landing, Quadro, Ultimato). */
export const FOLLOW_X_DELAY_MS = 4000;
/** Na página compartilhada (`?d=`): espera a pessoa ver a animação. */
export const FOLLOW_X_SHARED_DELAY_MS = 8000;

export interface FollowXRecord {
  /** Último dia (YYYY-MM-DD, data local) em que o convite apareceu. */
  lastShown: string | null;
  followed: boolean;
}

export type FollowXReason = 'first-visit' | 'new-day' | 'shown-today' | 'followed' | 'storage-unavailable';

type ReadStorage = Pick<Storage, 'getItem'> | null | undefined;
type WriteStorage = Pick<Storage, 'getItem' | 'setItem'> | null | undefined;

const pad = (n: number): string => String(n).padStart(2, '0');

/** Dia de calendário local do aparelho, `YYYY-MM-DD`. */
export function localDay(now: Date): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** `null` = storage indisponível (não mostra). Registro ilegível conta como 1ª visita. */
export function readFollowX(storage: ReadStorage): FollowXRecord | null {
  if (!storage) return null;
  let raw: string | null;
  try {
    raw = storage.getItem(FOLLOW_X_KEY);
  } catch {
    return null;
  }
  if (!raw) return { lastShown: null, followed: false };
  try {
    const v = JSON.parse(raw) as Partial<FollowXRecord> | null;
    return {
      lastShown: typeof v?.lastShown === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.lastShown) ? v.lastShown : null,
      followed: v?.followed === true,
    };
  } catch {
    return { lastShown: null, followed: false };
  }
}

export function followXDecision(record: FollowXRecord | null, today: string): { show: boolean; reason: FollowXReason } {
  if (!record) return { show: false, reason: 'storage-unavailable' };
  if (record.followed) return { show: false, reason: 'followed' };
  if (record.lastShown === null) return { show: true, reason: 'first-visit' };
  if (record.lastShown === today) return { show: false, reason: 'shown-today' };
  return { show: true, reason: 'new-day' };
}

/** Deve mostrar hoje? Lê o storage (com try/catch) e decide pela data local de `now`. */
export function shouldShowFollowX(storage: ReadStorage, now: Date): { show: boolean; reason: FollowXReason } {
  return followXDecision(readFollowX(storage), localDay(now));
}

function write(storage: WriteStorage, patch: Partial<FollowXRecord>): boolean {
  const current = readFollowX(storage);
  if (!storage || !current) return false;
  try {
    storage.setItem(FOLLOW_X_KEY, JSON.stringify({ ...current, ...patch }));
    return true;
  } catch {
    return false;
  }
}

/** Grava que o convite apareceu hoje. `false` se o storage falhou (aí ele não aparece). */
export function markFollowXShown(storage: WriteStorage, now: Date): boolean {
  return write(storage, { lastShown: localDay(now) });
}

/** Clicou em Seguir: nunca mais mostra. */
export function markFollowXFollowed(storage: WriteStorage, now: Date): boolean {
  return write(storage, { lastShown: localDay(now), followed: true });
}
