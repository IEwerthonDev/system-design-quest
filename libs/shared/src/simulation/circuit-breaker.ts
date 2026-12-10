import type { ApiGatewayConfig, ArchitectureGraph } from '../schema/architecture-graph';

export const BREAKER_RETRY_MAX = 1;
export const BREAKER_RETRY_BUDGET_PCT = 10;

/** A gateway behind a circuit breaker fails fast: at most 1 retry within a 10 % budget. */
export function withBreakerRetryLimits(c: ApiGatewayConfig): ApiGatewayConfig {
  return {
    ...c,
    retryMax: Math.min(BREAKER_RETRY_MAX, c.retryMax),
    retryBudgetPct: Math.min(BREAKER_RETRY_BUDGET_PCT, c.retryBudgetPct ?? BREAKER_RETRY_BUDGET_PCT),
  };
}

/** The drawing as the engine sees it: every gateway with its breaker on retries within the breaker limits. */
export function applyGatewayBreakers(g: ArchitectureGraph): ArchitectureGraph {
  if (!g.nodes.some((n) => n.config?.kind === 'api_gateway' && n.config.circuitBreaker === true)) return g;
  return {
    ...g,
    nodes: g.nodes.map((n) => (n.config?.kind === 'api_gateway' && n.config.circuitBreaker === true ? { ...n, config: withBreakerRetryLimits(n.config) } : n)),
  };
}

/** The drawing with every gateway's own breaker switched off: what the Ultimatum simulates, preview and wave alike (AD-139). */
export function withoutGatewayBreaker(g: ArchitectureGraph): ArchitectureGraph {
  if (!g.nodes.some((n) => n.config?.kind === 'api_gateway' && n.config.circuitBreaker !== undefined)) return g;
  return {
    ...g,
    nodes: g.nodes.map((n) => {
      if (n.config?.kind !== 'api_gateway' || n.config.circuitBreaker === undefined) return n;
      const config = { ...n.config };
      delete config.circuitBreaker;
      return { ...n, config };
    }),
  };
}
