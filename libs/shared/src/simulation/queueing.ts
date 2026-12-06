import type { LatencyDistribution } from './latency-distribution';

const SATURATION_FLOOR = 0.001;
/** A saturated node holds a full queue: about this many service times of waiting before a request is picked up. */
export const FULL_QUEUE_SERVICE_TIMES = 50;

export function utilization(arrivalRps: number, capacityRps: number): number {
  if (!Number.isFinite(capacityRps)) return 0;
  return arrivalRps / Math.max(capacityRps, 1e-9);
}

/** Sakasegawa approximation of the M/M/c mean queueing delay. */
export function meanWaitMs(serviceMs: number, rho: number, servers: number): number {
  if (serviceMs <= 0 || rho <= 0) return 0;
  const full = serviceMs * FULL_QUEUE_SERVICE_TIMES;
  if (rho >= 1) return full;
  const c = Math.max(1, servers);
  const busy = Math.min(rho, 1 - SATURATION_FLOOR);
  const exponent = Math.sqrt(2 * (c + 1)) - 1;
  return Math.min(full, (serviceMs * Math.pow(busy, exponent)) / (c * (1 - busy)));
}

/** Own time at a node: service plus a queueing tail shaped like an exponential wait. */
export function nodeTimeDistribution(serviceMs: number, waitMs: number): LatencyDistribution {
  if (waitMs <= 0) {
    return [{ p: 1, ms: serviceMs }];
  }
  return [
    { p: 0.5, ms: serviceMs + waitMs * 0.35 },
    { p: 0.4, ms: serviceMs + waitMs * 1.3 },
    { p: 0.08, ms: serviceMs + waitMs * 3 },
    { p: 0.02, ms: serviceMs + waitMs * 4.6 },
  ];
}

/**
 * Independent copies behind something that routes around a dead one: 1 − (1 − a)^N, never past
 * `ceiling` (the balancer and the zone still fail). Without failover a dead copy keeps getting traffic.
 */
export function redundantAvailability(instance: number, replicas: number, failover: boolean, ceiling = 1): number {
  if (!failover || replicas <= 1) return instance;
  return Math.max(instance, Math.min(ceiling, 1 - Math.pow(1 - instance, replicas)));
}
