import { hash32, type Seed } from './rng';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function isUtcDate(date: string): boolean {
  return DATE.test(date) && utcDay(new Date(`${date}T00:00:00Z`)) === date;
}

/** Same UTC day, same seed for everyone; shared by the Ultimato do dia and the Diagnóstico do dia. */
export function dailySeed(date: string): Seed {
  return hash32(date);
}

/** A seed from a link or a pasted value: a decimal uint32, or null. */
export function parseSeed(input: unknown): Seed | null {
  const text = typeof input === 'number' ? String(input) : typeof input === 'string' ? input.trim() : '';
  if (!/^\d{1,10}$/.test(text)) return null;
  const n = Number(text);
  return Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff ? n : null;
}
