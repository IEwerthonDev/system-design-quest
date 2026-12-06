import type { ComponentNode } from '../schema/architecture-graph';
import { cacheMonthlyCostUsd } from './cache-hit-rate';
import { computeMonthlyCostUsd, DEFAULT_VCPU, profileOf } from './component-profiles';

/** Monthly price of one unit of a node (one replica of one shard), before per-request charges. */
export function unitMonthlyCostUsd(node: ComponentNode): number {
  const p = profileOf(node.type);
  const c = node.config;
  if (c?.kind === 'cache') return cacheMonthlyCostUsd(c.maxMemoryGb);
  if (c?.kind === 'compute' && p.cpuMsPerRequest != null) return computeMonthlyCostUsd(c.vcpu ?? DEFAULT_VCPU);
  return p.monthlyCostUsd;
}
