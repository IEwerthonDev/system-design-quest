import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentNode, SimulationSettings } from './architecture-graph';
import { DEFAULT_SIMULATION, applySimulationChange, normalizeSimulation, resolveEffectiveWorkload, resolveWorkload } from './normalize-graph';
import { evaluateSimulation } from '../simulation/evaluate-simulation';

const sandboxSim: SimulationSettings = {
  running: true,
  speed: 1,
  traffic: 1,
  readRatio: 80,
  rps: 1_000,
  readRps: 800,
  writeRps: 200,
};

const n = (id: string, type: ComponentNode['type']): ComponentNode => ({
  id,
  type,
  label: id,
  position: { x: 0, y: 0 },
});

function graphWith(simulation: SimulationSettings): ArchitectureGraph {
  return {
    nodes: [n('client', 'client_web'), n('lb', 'load_balancer')],
    edges: [{ id: 'client-lb', from: 'client', to: 'lb', direction: 'forward' }],
    simulation,
  };
}

describe('simulation workload as a single source of truth', () => {
  it('traffic slider drives total RPS even when absolute fields are set', () => {
    const next = applySimulationChange(sandboxSim, { traffic: 3 });
    expect(resolveWorkload(next)).toEqual({ rps: 8_000, readRps: 6_400, writeRps: 1_600 });
    const evaluation = evaluateSimulation(graphWith(next));
    expect(evaluation.ingressRps).toBe(8_000);
    expect(evaluation.edgeRps['client-lb']).toBe(8_000);
  });

  it('RPS field drives total RPS and moves the slider to the nearest tier', () => {
    const next = applySimulationChange(sandboxSim, { rps: 25_000 });
    expect(next.traffic).toBe(4);
    expect(resolveWorkload(next)).toEqual({ rps: 25_000, readRps: 20_000, writeRps: 5_000 });
    expect(evaluateSimulation(graphWith(next)).ingressRps).toBe(25_000);
  });

  it('Reads vs Writes slider re-splits the same total', () => {
    const next = applySimulationChange(sandboxSim, { readRatio: 50 });
    expect(resolveWorkload(next)).toEqual({ rps: 1_000, readRps: 500, writeRps: 500 });
  });

  it('Reads/s and Writes/s fields update the total and the read ratio', () => {
    const next = applySimulationChange(sandboxSim, { writeRps: 1_200 });
    expect(next.readRatio).toBe(40);
    expect(resolveWorkload(next)).toEqual({ rps: 2_000, readRps: 800, writeRps: 1_200 });
  });

  it('starting from tier-only settings, the RPS field still applies', () => {
    const next = applySimulationChange({ running: false, speed: 1, traffic: 1, readRatio: 80 }, { rps: 3_000 });
    expect(resolveWorkload(next).rps).toBe(3_000);
  });

  it('a stale split never overrides an explicit total', () => {
    const sim = normalizeSimulation({ ...sandboxSim, rps: 5_000 });
    expect(resolveWorkload(sim)).toEqual({ rps: 5_000, readRps: 4_000, writeRps: 1_000 });
  });

  it('non-workload changes keep the workload', () => {
    const next = applySimulationChange(sandboxSim, { running: false });
    expect(next.running).toBe(false);
    expect(resolveWorkload(next)).toEqual({ rps: 1_000, readRps: 800, writeRps: 200 });
  });
});

describe('resolveEffectiveWorkload', () => {
  it('fills unset fields with the defaults the engine runs with', () => {
    const effective = resolveEffectiveWorkload({ ...DEFAULT_SIMULATION, traffic: 2 });
    expect(effective).toMatchObject({
      rps: 2000,
      readRps: 1600,
      writeRps: 400,
      networkLatencyMs: 30,
      targetAvailability: 99.9,
      growthFactor: 1,
    });
  });
});
