import { mulberry32 } from '../incident/prng';

export type Seed = number;

/** xmur3 over a string, first output: an integer hash identical in every JS engine. */
export function hash32(text: string): number {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

export type StreamName = 'offer' | 'strike' | 'target' | 'reward' | 'reroll' | 'boon' | 'boon-offer';

/** Independent random stream derived from the seed: same seed and parts, same sequence. */
export function stream(seed: Seed, name: StreamName, ...parts: (string | number)[]): () => number {
  return mulberry32(hash32(`${seed >>> 0}:${name}:${parts.join(':')}`));
}

/** Integer-weighted pick in the stable order of `items`; weights ≤ 0 never win. */
export function weightedPick<T>(items: readonly T[], weights: readonly number[], rng: () => number): number {
  const total = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (total <= 0) return -1;
  let pick = Math.floor(rng() * total);
  for (let i = 0; i < items.length; i++) {
    const w = Math.max(0, weights[i]!);
    if (pick < w) return i;
    pick -= w;
  }
  return items.length - 1;
}

export function weightedSampleWithoutReplacement<T>(items: readonly T[], weights: readonly number[], count: number, rng: () => number): T[] {
  const pool = items.map((item, i) => ({ item, w: weights[i]! }));
  const out: T[] = [];
  while (out.length < count && pool.length > 0) {
    const i = weightedPick(pool, pool.map((p) => p.w), rng);
    if (i < 0) break;
    out.push(pool[i]!.item);
    pool.splice(i, 1);
  }
  return out;
}
