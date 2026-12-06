import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentNode, ComputeConfig } from '../schema/architecture-graph';
import { defaultConfigForType, normalizeNode } from '../schema/normalize-graph';
import { COMPONENT_PROFILES, COMPUTE_USD_PER_VCPU_MONTH, computeRpsPerReplica, rpsPerReplica, VCPU_SIZES } from './component-profiles';
import { evaluateSimulation } from './evaluate-simulation';

function design(app: Partial<ComponentNode>, rps = 1_000): ArchitectureGraph {
  return {
    nodes: [
      { id: 'client', type: 'client_web', label: 'Client', position: { x: 0, y: 0 } },
      { id: 'app', type: 'app_server', label: 'App', replicas: 1, position: { x: 1, y: 0 }, ...app },
    ],
    edges: [{ id: 'client-app', from: 'client', to: 'app', direction: 'forward' }],
    simulation: { running: true, speed: 1, traffic: 1, readRatio: 80, rps },
  };
}

const sized = (vcpu: number): ComputeConfig => ({ kind: 'compute', stateless: true, vcpu, maxRpsPerReplica: 0 });

describe('RPS per replica = vCPU × 1000 ÷ CPU ms per request', () => {
  it('4 vCPU at 10 ms of CPU per request is about 400 rps', () => {
    expect(rpsPerReplica(4, 10)).toBe(400);
  });

  it('an App Server burns 2 ms of CPU per request: 1 vCPU serves 500 rps, 4 vCPU serve 2,000', () => {
    expect(COMPONENT_PROFILES.app_server.cpuMsPerRequest).toBe(2);
    expect(computeRpsPerReplica('app_server', 1)).toBe(500);
    expect(evaluateSimulation(design({ config: sized(1) })).runtime.app?.capacityRps).toBe(500);
    expect(evaluateSimulation(design({})).runtime.app?.capacityRps).toBe(2_000);
    expect(defaultConfigForType('app_server')).toMatchObject({ kind: 'compute', vcpu: 4, maxRpsPerReplica: 2_000 });
  });

  it('one small replica saturates under a load a larger instance or more replicas hold', () => {
    expect(evaluateSimulation(design({ config: sized(1) })).nodes.app).toBe('hot');
    expect(evaluateSimulation(design({ config: sized(4) })).nodes.app).not.toBe('hot');
    const six = evaluateSimulation(design({ replicas: 6, config: sized(1) }));
    expect(six.runtime.app?.capacityRps).toBe(3_000);
    expect(six.nodes.app).not.toBe('hot');
  });

  it('capacity doubles with every size, and so does the bill: no size is a free lunch', () => {
    const at = (vcpu: number) => evaluateSimulation(design({ config: sized(vcpu) }));
    for (let i = 1; i < VCPU_SIZES.length; i++) {
      const small = at(VCPU_SIZES[i - 1]!);
      const large = at(VCPU_SIZES[i]!);
      expect(large.runtime.app!.capacityRps).toBe(small.runtime.app!.capacityRps * 2);
      expect(large.costByNode!.app).toBeCloseTo(small.costByNode!.app! * 2, 6);
    }
    expect(at(4).costByNode!.app).toBe(4 * COMPUTE_USD_PER_VCPU_MONTH);
  });

  it('the RPS on the node is always the derived one: a typed value only picks the nearest size up', () => {
    const typed = (maxRpsPerReplica: number, vcpu?: number) =>
      normalizeNode({ id: 'a', type: 'app_server', label: 'a', position: { x: 0, y: 0 }, config: { kind: 'compute', stateless: true, maxRpsPerReplica, ...(vcpu ? { vcpu } : {}) } }).config as ComputeConfig;
    expect(typed(100_000, 4)).toMatchObject({ vcpu: 4, maxRpsPerReplica: 2_000 });
    expect(typed(200)).toMatchObject({ vcpu: 1, maxRpsPerReplica: 500 });
    expect(typed(2_000)).toMatchObject({ vcpu: 4, maxRpsPerReplica: 2_000 });
    expect(typed(100_000)).toMatchObject({ vcpu: 64, maxRpsPerReplica: 32_000 });
    expect(typed(2_000, 5)).toMatchObject({ vcpu: 8 });
  });
});
