import type { ArchitectureGraph } from '../schema/architecture-graph';
import { resolveChaosEffects, type ChaosContext, type ChaosEffects } from '../resilience/chaos-modifiers';
import { evaluateSimulationWith, type SimulationEvaluation } from './evaluate-core';
import { duplicateWrites } from './idempotency';

export * from './evaluate-core';

/**
 * Deterministic request-flow simulation: role-aware routing, cache-aside reads, queueing delay,
 * load shedding, retries, path availability and cost. Speed is visual-only and never read here.
 * The engine lives in `evaluate-core.ts`; the chaos catalog and the duplicate writes (AD-142) come in from here so
 * the landing stage, which uses neither, keeps them out of its entry chunk (AD-061).
 */
export function evaluateSimulation(graph: ArchitectureGraph, chaos?: ChaosContext | ChaosEffects | null): SimulationEvaluation {
  return evaluateSimulationWith(graph, chaos, { resolveChaos: resolveChaosEffects, duplicateWrites });
}
