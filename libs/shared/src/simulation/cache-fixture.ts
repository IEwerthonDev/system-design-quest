import { cacheHitRate, TTL_REFRESH_SECONDS, type CacheWorkload } from './cache-hit-rate';

const MAX_GB = 128;
const MAX_TTL_SECONDS = 86_400;

/** Test fixtures only: the memory (whole GB) and TTL that give `hitRatePct` on `workload`. */
export function cacheFor(hitRatePct: number, workload: CacheWorkload = {}): { maxMemoryGb: number; ttlSeconds: number } {
  const target = Math.min(1, Math.max(0, hitRatePct / 100));
  const coverageAt = (gb: number) => cacheHitRate({ maxMemoryGb: gb, ttlSeconds: MAX_TTL_SECONDS }, workload).coverage;
  let maxMemoryGb = 1;
  while (maxMemoryGb < MAX_GB && coverageAt(maxMemoryGb) * (MAX_TTL_SECONDS / (MAX_TTL_SECONDS + TTL_REFRESH_SECONDS)) < target) maxMemoryGb++;
  const freshness = Math.min(0.99999, target / Math.max(1e-9, coverageAt(maxMemoryGb)));
  const ttl = Math.round((TTL_REFRESH_SECONDS * freshness) / (1 - freshness));
  return { maxMemoryGb, ttlSeconds: Math.min(MAX_TTL_SECONDS, Math.max(1, ttl)) };
}
