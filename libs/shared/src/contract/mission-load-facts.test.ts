import { describe, expect, it } from 'vitest';
import { applySimulationChange, getMission, isLockedToMission, lockSimulationToMission, MISSION_FIXTURES, MISSIONS } from '../index';
import { missionLoadFacts } from './mission-load-facts';

describe('mission load (C4/F2)', () => {
  const f2 = getMission('rate-limiter')!;

  it('locks the workload to the mission and keeps running and speed', () => {
    const sim = lockSimulationToMission({ running: true, speed: 5, traffic: 3, readRatio: 10, rps: 99 } as never, f2.workload);
    expect(sim.rps).toBe(5_000);
    expect(sim.readRatio).toBe(90);
    expect(sim.excessShare).toBe(0.2);
    expect(sim.running).toBe(true);
    expect(sim.speed).toBe(5);
    expect(isLockedToMission(sim, f2.workload)).toBe(true);
    expect(isLockedToMission({ ...sim, rps: 7_000 }, f2.workload)).toBe(false);
  });

  it('the lock survives the normal simulation updates (running, speed) for every mission', () => {
    for (const m of MISSIONS) {
      const locked = lockSimulationToMission(undefined, m.workload);
      expect(isLockedToMission(applySimulationChange(locked, { running: true, speed: 2 }), m.workload)).toBe(true);
    }
  });

  it('puts the estimate next to the mission number and the drawing', () => {
    const facts = missionLoadFacts(f2, { replicas: 10, peak: 2_000 }, MISSION_FIXTURES['rate-limiter/great']!);
    const replicas = facts.estimates.find((e) => e.id === 'replicas')!;
    expect(replicas).toMatchObject({ answer: 10, guess: 10, ok: true, drawing: { kind: 'replicas', value: 4 } });
    const peak = facts.estimates.find((e) => e.id === 'peak')!;
    expect(peak).toMatchObject({ guess: 2_000, ok: false, feedsWorkload: 'peakMultiplier', drawing: null });
    expect(facts.estimates.find((e) => e.id === 'memory')!.guess).toBeNull();
  });
});
