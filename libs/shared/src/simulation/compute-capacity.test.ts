import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import { defaultConfigForType } from '../schema/normalize-graph';
import { evaluateSimulation } from './evaluate-simulation';

function design(app: Partial<ComponentNode>): ArchitectureGraph {
  return {
    nodes: [
      { id: 'client', type: 'client_web', label: 'Client', position: { x: 0, y: 0 } },
      { id: 'app', type: 'app_server', label: 'App', replicas: 1, position: { x: 1, y: 0 }, ...app },
    ],
    edges: [{ id: 'client-app', from: 'client', to: 'app', direction: 'forward' }],
    simulation: { running: true, speed: 1, traffic: 1, readRatio: 80, rps: 1_000 },
  };
}

describe('compute maxRpsPerReplica', () => {
  it('saturates one replica configured for 200 RPS under 1000 RPS', () => {
    const evaluation = evaluateSimulation(
      design({ config: { kind: 'compute', stateless: true, maxRpsPerReplica: 200 } }),
    );
    expect(evaluation.nodes.app).toBe('hot');
    expect(evaluation.runtime.app?.capacityRps).toBe(200);
  });

  it('scales capacity with replicas', () => {
    const evaluation = evaluateSimulation(
      design({ replicas: 6, config: { kind: 'compute', stateless: true, maxRpsPerReplica: 200 } }),
    );
    expect(evaluation.runtime.app?.capacityRps).toBe(1_200);
    expect(evaluation.nodes.app).not.toBe('hot');
  });

  it('defaults to the app server profile capacity', () => {
    const cfg = defaultConfigForType('app_server');
    expect(cfg).toMatchObject({ kind: 'compute', maxRpsPerReplica: 2_000 });
    expect(evaluateSimulation(design({})).runtime.app?.capacityRps).toBe(2_000);
  });
});
