import { describe, expect, it } from 'vitest';
import { sloFromRequirements } from './slo';

describe('sloFromRequirements', () => {
  it('reads p99 and availability in Portuguese and English', () => {
    expect(sloFromRequirements(['Redirecionamento com p99 ≤ 80 ms', 'Disponibilidade ≥ 99,9 %'])).toEqual({ latencyP99TargetMs: 80, availabilityTarget: 99.9 });
    expect(sloFromRequirements(['Redirect with p99 ≤ 80 ms', 'Availability ≥ 99.95%'])).toEqual({ latencyP99TargetMs: 80, availabilityTarget: 99.95 });
  });
  it('leaves out what the player did not promise', () => {
    expect(sloFromRequirements(['100 milhões de links novos por dia (~1.160 escritas/s)'])).toEqual({});
  });
});
