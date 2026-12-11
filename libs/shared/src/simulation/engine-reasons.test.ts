import { describe, expect, it } from 'vitest';
import { getChaosEvent } from '../index';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import { ENGINE_REASON_CODES, engineReasonText } from './engine-reasons';
import { evaluateSimulation } from './evaluate-simulation';
import { cacheFor } from './cache-fixture';

function hotDb(): ArchitectureGraph {
  return {
    nodes: [
      { id: 'client', type: 'client_web', label: 'Client', replicas: 1, position: { x: 0, y: 0 } },
      { id: 'app', type: 'app_server', label: 'App', replicas: 5, position: { x: 100, y: 0 } },
      { id: 'cache', type: 'cache_redis', label: 'Cache', replicas: 1, position: { x: 200, y: 0 }, config: cacheFor(10) },
      { id: 'db', type: 'sql_db', label: 'DB', replicas: 1, position: { x: 300, y: 0 } },
    ],
    edges: [
      { id: 'e1', from: 'client', to: 'app', direction: 'forward' },
      { id: 'e2', from: 'app', to: 'cache', direction: 'forward' },
      { id: 'e3', from: 'app', to: 'db', direction: 'forward' },
    ],
    simulation: { running: true, speed: 5, traffic: 5, readRatio: 90 },
  } as ArchitectureGraph;
}

describe('motivos do motor como código + parâmetros (AD-133)', () => {
  it('todo código tem texto em PT e em EN, e eles diferem', () => {
    for (const code of ENGINE_REASON_CODES) {
      const r = { code, pct: 140, eventPt: 'Pico de tráfego', eventEn: 'Traffic spike' };
      const pt = engineReasonText(r, 'pt-BR');
      const en = engineReasonText(r, 'en');
      expect(pt.length, code).toBeGreaterThan(0);
      expect(en.length, code).toBeGreaterThan(0);
      if (code !== 'event') expect(en, code).not.toBe(pt);
    }
    expect(engineReasonText({ code: 'over-capacity', pct: 140 }, 'en')).toBe("Load above this node's capacity (140% in use)");
    expect(engineReasonText({ code: 'event-down', eventPt: 'Queda', eventEn: 'Outage' }, 'en')).toBe('Down: Outage');
  });

  it('a avaliação devolve o código e o texto PT de `reasons` sai do mesmo código', () => {
    const ev = evaluateSimulation(hotDb());
    expect(ev.nodes.db).toBe('hot');
    expect(ev.reasonCodes.db).toEqual({ code: 'sql-shards' });
    expect(ev.reasons.db).toBe('Shards/skew limitam capacidade do SQL');
    expect(engineReasonText(ev.reasonCodes.db!, 'en')).toBe('Shards/skew limit the SQL capacity');
    expect(Object.keys(ev.reasonCodes).sort()).toEqual(Object.keys(ev.reasons).sort());
    for (const id of Object.keys(ev.reasons)) expect(ev.reasons[id]).toBe(engineReasonText(ev.reasonCodes[id]!, 'pt-BR'));
  });

  it('sob caos, o motivo leva o nome do evento nos dois idiomas', () => {
    const g = hotDb();
    const event = getChaosEvent('instance_crash')!;
    const ev = evaluateSimulation(g, { eventId: event.id, targetNodeId: 'db' });
    const r = ev.reasonCodes.db;
    expect(r?.code === 'event' || r?.code === 'event-down').toBe(true);
    expect(engineReasonText(r!, 'en')).not.toBe(engineReasonText(r!, 'pt-BR'));
  });
});
