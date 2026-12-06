import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentConfig, ComponentNode } from '../schema/architecture-graph';
import { design, e, gateway, n, sql } from '../missions/fichas/kit';
import { REDUNDANCY_CEILING, SELF_RUN_INSTANCE_AVAILABILITY } from './component-profiles';
import { evaluateSimulation } from './evaluate-simulation';
import { nodeAvailability } from './request-paths';

const light = (g: ArchitectureGraph): ArchitectureGraph => ({
  ...g,
  simulation: { running: false, speed: 1, traffic: 1, readRatio: 80, rps: 500, readRps: 400, writeRps: 100 },
});

const lb = (healthCheck = true): ComponentConfig => ({ kind: 'lb', algorithm: 'round_robin', healthCheck });

function behindLb(app: ComponentNode, db: ComponentConfig, healthCheck = true): ArchitectureGraph {
  return light(design([n('c', 'client_web'), n('lb', 'load_balancer', 1, lb(healthCheck)), app, n('db', 'sql_db', 1, db)], [e('c', 'lb'), e('lb', 'app'), e('app', 'db')]));
}

const availabilityOf = (g: ArchitectureGraph): number => evaluateSimulation(g).availability;

describe('steady-state availability comes from redundancy (MTBF/MTTR), not from load alone', () => {
  it('without redundancy a drawing never reaches 99.9 %, even with capacity to spare or gateway retries', () => {
    const lone = [
      light(design([n('c', 'client_web'), n('app', 'app_server', 1), n('db', 'sql_db', 1, sql())], [e('c', 'app'), e('app', 'db')])),
      behindLb(n('app', 'app_server', 1), sql(1, 3)),
      behindLb(n('app', 'app_server', 4), sql()),
      light(
        design(
          [n('c', 'client_web'), n('gw', 'api_gateway', 2, gateway(3)), n('app', 'app_server', 1), n('db', 'sql_db', 1, sql(1, 3))],
          [e('c', 'gw'), e('gw', 'app'), e('app', 'db')],
        ),
      ),
      light(
        design(
          [n('c', 'client_web'), n('gw', 'api_gateway', 1, gateway(0)), n('lb', 'load_balancer', 1, lb()), n('app', 'app_server', 4), n('db', 'sql_db', 1, sql(1, 3))],
          [e('c', 'gw'), e('gw', 'lb'), e('lb', 'app'), e('app', 'db')],
        ),
      ),
    ];
    for (const g of lone) {
      const ev = evaluateSimulation(g);
      expect(Math.max(...Object.values(ev.runtime).map((r) => r.utilization))).toBeLessThan(0.5);
      expect(ev.availability).toBeLessThan(99.9);
    }
  });

  it('two replicas behind a balancer with health check, plus a database replica with failover, reach 99.9 %', () => {
    expect(availabilityOf(behindLb(n('app', 'app_server', 2), sql(1, 2)))).toBeGreaterThanOrEqual(99.9);
  });

  it('without the health check the balancer keeps sending to the dead replica: the copies do not help', () => {
    expect(availabilityOf(behindLb(n('app', 'app_server', 2), sql(1, 2), false))).toBeLessThan(99.9);
  });

  it('a lone instance sits at ~99.5 %; N copies give 1 − (1 − a)^N, never past the zone ceiling', () => {
    const a = SELF_RUN_INSTANCE_AVAILABILITY;
    expect(a).toBe(0.995);
    expect(nodeAvailability(n('app', 'app_server', 1), 'read', true)).toBe(a);
    expect(nodeAvailability(n('app', 'app_server', 2), 'read', true)).toBe(Math.min(REDUNDANCY_CEILING, 1 - (1 - a) ** 2));
    expect(nodeAvailability(n('app', 'app_server', 10), 'read', true)).toBe(REDUNDANCY_CEILING);
  });

  it('a SQL primary alone writes at ~99.5 %; with a replica that takes over it writes at ~99.95 %', () => {
    expect(nodeAvailability(n('db', 'sql_db', 1, sql(1, 1)), 'write', true)).toBeCloseTo(0.995, 6);
    expect(nodeAvailability(n('db', 'sql_db', 1, sql(1, 2)), 'write', true)).toBeCloseTo(0.9995, 6);
    expect(nodeAvailability(n('db', 'sql_db', 1, sql(1, 2)), 'write', false)).toBeCloseTo(0.995, 6);
  });
});
