export type FxQuality = 'high' | 'medium' | 'low' | 'off';

export interface QualityEnv {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  saveData?: boolean;
  coarsePointer?: boolean;
  canvas2d?: boolean;
}

export interface QualityBudget {
  /** Live particle ceiling (VFX.md §3.4). */
  particles: number;
  /** Share of the ceiling the traffic packets may take. */
  packets: number;
  dpr: number;
  /** Nodes that may smoke at once. */
  smokeNodes: number;
  tremor: boolean;
  shards: number;
  blur: boolean;
}

export const QUALITY_BUDGET: Record<FxQuality, QualityBudget> = {
  high: { particles: 1200, packets: 480, dpr: 1.5, smokeNodes: 3, tremor: true, shards: 14, blur: true },
  medium: { particles: 600, packets: 240, dpr: 1.25, smokeNodes: 3, tremor: true, shards: 12, blur: false },
  low: { particles: 250, packets: 100, dpr: 1, smokeNodes: 1, tremor: false, shards: 8, blur: false },
  off: { particles: 0, packets: 0, dpr: 1, smokeNodes: 0, tremor: false, shards: 0, blur: false },
};

const ORDER: FxQuality[] = ['high', 'medium', 'low', 'off'];

export function detectQuality(env: QualityEnv): FxQuality {
  if (env.canvas2d === false) return 'off';
  if (env.coarsePointer || env.saveData || (env.deviceMemory != null && env.deviceMemory <= 4)) return 'low';
  if ((env.hardwareConcurrency ?? 0) >= 8) return 'high';
  return 'medium';
}

export function readQualityEnv(): QualityEnv {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return { canvas2d: false };
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const canvas2d = typeof CanvasRenderingContext2D !== 'undefined';
  return {
    hardwareConcurrency: nav.hardwareConcurrency,
    deviceMemory: nav.deviceMemory,
    saveData: nav.connection?.saveData,
    coarsePointer: typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches,
    canvas2d,
  };
}

export function lowerQuality(q: FxQuality): FxQuality {
  return ORDER[Math.min(ORDER.length - 1, ORDER.indexOf(q) + 1)]!;
}

const WINDOW_MS = 2000;
const SLOW_FRAME_MS = 20;

/**
 * Drops one quality level when the p95 frame time stays above 20 ms for 2 s in a row; never climbs back in the
 * same session (VFX.md §3.5). Fed by the director's single frame loop.
 */
export function createFrameGovernor(): { sample(frameMs: number): boolean; reset(): void } {
  let frames: number[] = [];
  let span = 0;
  return {
    sample(frameMs) {
      frames.push(frameMs);
      span += frameMs;
      if (span < WINDOW_MS) return false;
      const sorted = [...frames].sort((a, b) => a - b);
      const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]!;
      frames = [];
      span = 0;
      return p95 > SLOW_FRAME_MS;
    },
    reset() {
      frames = [];
      span = 0;
    },
  };
}
