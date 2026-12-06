import { parseSeed } from '@sdq/shared';

export const ULTIMATO_PARAM = 'ultimato';

/** A fresh uint32 for "Semente livre" with the field left empty. */
export function randomSeed(): number {
  const buf = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf);
    return buf[0]!;
  }
  return (Date.now() * 2654435761) >>> 0;
}

/** `?ultimato=<seed>`: absent, or present with the seed (null when it is not a valid uint32). */
export function readUltimatoParam(search: string): { present: false } | { present: true; raw: string; seed: number | null } {
  const raw = new URLSearchParams(search).get(ULTIMATO_PARAM);
  if (raw === null) return { present: false };
  return { present: true, raw, seed: parseSeed(raw) };
}

/** The query string of the game URL: `ultimato=<seed>` set (or removed with null), other params kept. */
export function withUltimatoParam(search: string, seed: number | null): string {
  const params = new URLSearchParams(search);
  if (seed === null) params.delete(ULTIMATO_PARAM);
  else params.set(ULTIMATO_PARAM, String(seed));
  const q = params.toString();
  return q ? `?${q}` : '';
}
