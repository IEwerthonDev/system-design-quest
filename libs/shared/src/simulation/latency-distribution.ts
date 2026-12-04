export interface LatencyBucket {
  p: number;
  ms: number;
}

export type LatencyDistribution = LatencyBucket[];

const MAX_BUCKETS = 48;

export function point(ms: number, mass = 1): LatencyDistribution {
  return mass > 0 ? [{ p: mass, ms }] : [];
}

export function massOf(dist: LatencyDistribution): number {
  return dist.reduce((sum, b) => sum + b.p, 0);
}

export function scale(dist: LatencyDistribution, factor: number): LatencyDistribution {
  return factor <= 0 ? [] : dist.map((b) => ({ p: b.p * factor, ms: b.ms }));
}

export function shift(dist: LatencyDistribution, ms: number): LatencyDistribution {
  return dist.map((b) => ({ p: b.p, ms: b.ms + ms }));
}

function compact(dist: LatencyDistribution): LatencyDistribution {
  const sorted = dist.filter((b) => b.p > 1e-12).sort((a, b) => a.ms - b.ms);
  if (sorted.length <= MAX_BUCKETS) {
    return sorted;
  }
  const total = massOf(sorted);
  const target = total / MAX_BUCKETS;
  const out: LatencyDistribution = [];
  let p = 0;
  let weighted = 0;
  for (const b of sorted) {
    p += b.p;
    weighted += b.p * b.ms;
    if (p >= target) {
      out.push({ p, ms: weighted / p });
      p = 0;
      weighted = 0;
    }
  }
  if (p > 0) {
    out.push({ p, ms: weighted / p });
  }
  return out;
}

export function sequence(a: LatencyDistribution, b: LatencyDistribution): LatencyDistribution {
  const out: LatencyDistribution = [];
  for (const x of a) {
    for (const y of b) {
      out.push({ p: x.p * y.p, ms: x.ms + y.ms });
    }
  }
  return compact(out);
}

export function mixture(parts: Array<{ weight: number; dist: LatencyDistribution }>): LatencyDistribution {
  const out: LatencyDistribution = [];
  for (const { weight, dist } of parts) {
    if (weight <= 0) continue;
    for (const b of dist) {
      out.push({ p: b.p * weight, ms: b.ms });
    }
  }
  return compact(out);
}

export function truncateAt(
  dist: LatencyDistribution,
  timeoutMs: number,
): LatencyDistribution {
  return dist.filter((b) => b.ms <= timeoutMs);
}

export function percentileOf(dist: LatencyDistribution, pct: number): number {
  const total = massOf(dist);
  if (total <= 0) return 0;
  const sorted = [...dist].sort((a, b) => a.ms - b.ms);
  const goal = (pct / 100) * total;
  let acc = 0;
  for (const b of sorted) {
    acc += b.p;
    if (acc >= goal - 1e-12) {
      return b.ms;
    }
  }
  return sorted[sorted.length - 1]!.ms;
}

export function meanOf(dist: LatencyDistribution): number {
  const total = massOf(dist);
  if (total <= 0) return 0;
  return dist.reduce((sum, b) => sum + b.p * b.ms, 0) / total;
}
