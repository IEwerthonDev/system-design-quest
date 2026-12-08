/** Load of one node as the simulation reports it. */
export interface NodeStrain {
  /** 1 = at capacity. */
  utilization: number;
  /** Share of the offered load turned away (0–1). */
  refused: number;
  /** Share of the requests that fail (a disaster), 0–1. */
  failing?: number;
  down?: boolean;
}

export type HealthTone = 'ok' | 'warn' | 'hot';

/** Health starts to drop at the same 70 % where a node turns warm on the canvas. */
export const HEALTH_STRAIN_FROM = 0.7;

/**
 * Hit points of a node in the horde (AD-116), 0–1: full up to 70 % load, half at capacity, and below half
 * only while it turns requests away or fails them; zero when it is down. Fixing the node gives them back.
 */
export function nodeHealth(s: NodeStrain): number {
  if (s.down) return 0;
  const lost = Math.max(0, Math.min(1, Math.max(s.refused, s.failing ?? 0)));
  if (lost > 0.0005) return Math.max(0.05, 0.5 * (1 - lost));
  const u = Math.max(0, s.utilization);
  if (u <= HEALTH_STRAIN_FROM) return 1;
  return Math.max(0.5, 1 - ((u - HEALTH_STRAIN_FROM) / (1 - HEALTH_STRAIN_FROM)) * 0.5);
}

export function healthTone(hp: number): HealthTone {
  if (hp >= 0.75) return 'ok';
  if (hp > 0.5) return 'warn';
  return 'hot';
}
