export const NO_LATENCY = '—';

/** A latency only means something when requests are served; otherwise show a dash, never "0ms". */
export function formatLatencyMs(value: number, availability: number): string {
  if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(availability) || availability <= 0) {
    return NO_LATENCY;
  }
  return `${value}ms`;
}

export function formatLatencyPair(first: number, second: number, availability: number): string {
  const a = formatLatencyMs(first, availability);
  const b = formatLatencyMs(second, availability);
  if (a === NO_LATENCY && b === NO_LATENCY) {
    return NO_LATENCY;
  }
  return `${a.replace(/ms$/, '')} / ${b}`;
}
