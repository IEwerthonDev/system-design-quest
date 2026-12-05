import type { Locale } from '../schema/problem';

export const TRAFFIC_MIN_RPS = 100;
export const TRAFFIC_MAX_RPS = 1_000_000;
/** Labelled marks of the log traffic control; ↑/↓ in the RPS field jump between them. */
export const TRAFFIC_MARKS_RPS: readonly number[] = [1_000, 10_000, 100_000, 1_000_000];
/** Positions on the slider track (0 → TRAFFIC_MIN_RPS, TRAFFIC_SLIDER_STEPS → TRAFFIC_MAX_RPS). */
export const TRAFFIC_SLIDER_STEPS = 1000;
/** Highest ingress any workload field accepts: room for a 5× surge on the slider maximum and for headroom search. */
export const MAX_INGRESS_RPS = 20_000_000;
export const MAX_REPLICAS = 10_000;
/** Ceiling for rate limit and WebSocket fan-out settings. */
export const MAX_CONFIG_RATE = MAX_INGRESS_RPS;

const DECADES = Math.log10(TRAFFIC_MAX_RPS / TRAFFIC_MIN_RPS);

function twoSignificant(n: number): number {
  if (n <= 0) return 0;
  const magnitude = Math.pow(10, Math.floor(Math.log10(n)) - 1);
  return Math.round(n / magnitude) * magnitude;
}

/** Slider position (0–TRAFFIC_SLIDER_STEPS) to RPS on a log scale, rounded to two significant digits. */
export function trafficPositionToRps(position: number): number {
  const p = Math.min(TRAFFIC_SLIDER_STEPS, Math.max(0, position)) / TRAFFIC_SLIDER_STEPS;
  return twoSignificant(TRAFFIC_MIN_RPS * Math.pow(10, p * DECADES));
}

/** RPS to the nearest slider position; values outside the track pin to its ends. */
export function rpsToTrafficPosition(rps: number): number {
  const clamped = Math.min(TRAFFIC_MAX_RPS, Math.max(TRAFFIC_MIN_RPS, rps));
  return Math.round((Math.log10(clamped / TRAFFIC_MIN_RPS) / DECADES) * TRAFFIC_SLIDER_STEPS);
}

/** Next mark above/below the current ingress (the slider minimum is the lowest stop). */
export function stepTrafficMark(current: number, direction: 1 | -1): number {
  const stops = [TRAFFIC_MIN_RPS, ...TRAFFIC_MARKS_RPS];
  if (direction > 0) return stops.find((v) => v > current) ?? stops[stops.length - 1]!;
  return [...stops].reverse().find((v) => v < current) ?? stops[0]!;
}

/** Millions with at most one decimal: "1M", "6.1M" (en) / "1 mi", "6,1 mi" (pt-BR). */
export function formatMillions(value: number, locale: Locale): string {
  const m = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: 1 }).format(
    Math.round(value / 100_000) / 10,
  );
  return locale === 'en' ? `${m}M` : `${m} mi`;
}
