import { describe, expect, it } from 'vitest';
import { normalizeGraph, normalizeSimulation } from '../schema/normalize-graph';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import { formatUsd } from '../judge/evaluate-cost-budget';
import { findHeadroom } from './headroom';
import {
  formatMillions,
  rpsToTrafficPosition,
  stepTrafficMark,
  TRAFFIC_MARKS_RPS,
  TRAFFIC_SLIDER_STEPS,
  trafficPositionToRps,
} from './traffic-scale';

describe('controle de tráfego logarítmico até 1.000.000 RPS (CANVAS-V2 HUD)', () => {
  it('vai de 100 a 1.000.000 com as marcas 1k · 10k · 100k · 1M em posições iguais', () => {
    expect(trafficPositionToRps(0)).toBe(100);
    expect(trafficPositionToRps(TRAFFIC_SLIDER_STEPS)).toBe(1_000_000);
    expect(TRAFFIC_MARKS_RPS.map(rpsToTrafficPosition)).toEqual([250, 500, 750, 1000]);
    for (const mark of TRAFFIC_MARKS_RPS) expect(trafficPositionToRps(rpsToTrafficPosition(mark))).toBe(mark);
  });

  it('é monotônico e arredonda para dois algarismos', () => {
    let last = 0;
    for (let p = 0; p <= TRAFFIC_SLIDER_STEPS; p += 7) {
      const rps = trafficPositionToRps(p);
      expect(rps).toBeGreaterThanOrEqual(last);
      expect(String(rps).replace(/0+$/, '').length).toBeLessThanOrEqual(2);
      last = rps;
    }
  });

  it('valores fora do trilho prendem nas pontas (o campo aceita o valor exato)', () => {
    expect(rpsToTrafficPosition(5)).toBe(0);
    expect(rpsToTrafficPosition(3_060_000)).toBe(TRAFFIC_SLIDER_STEPS);
  });

  it('↑/↓ pulam entre as marcas', () => {
    expect(stepTrafficMark(306_000, 1)).toBe(1_000_000);
    expect(stepTrafficMark(306_000, -1)).toBe(100_000);
    expect(stepTrafficMark(100, -1)).toBe(100);
  });

  it('formata milhões com M (en) e mi (pt-BR)', () => {
    expect(formatMillions(1_000_000, 'en')).toBe('1M');
    expect(formatMillions(3_060_000, 'pt-BR')).toBe('3,1 mi');
  });

  it('a carga aceita 1M, o pico de 5× e a pergunta 10× da M2 sem cortar', () => {
    expect(normalizeSimulation({ running: false, speed: 1, traffic: 1, readRatio: 98, rps: 5_000_000 }).rps).toBe(5_000_000);
    expect(normalizeSimulation({ running: false, speed: 1, traffic: 1, readRatio: 98, rps: 3_060_000 }).rps).toBe(3_060_000);
  });

  it('réplicas até 10.000 e limite do limitador acima de 1M', () => {
    const g = normalizeGraph({
      nodes: [
        { id: 'w', type: 'worker', label: 'W', replicas: 2150, position: { x: 0, y: 0 } },
        { id: 'rl', type: 'rate_limiter', label: 'RL', position: { x: 0, y: 0 }, config: { kind: 'rate_limiter', algorithm: 'token_bucket', limitPerSec: 5_000_000, scope: 'global' } },
      ],
      edges: [],
    });
    expect(g.nodes[0]!.replicas).toBe(2150);
    expect(g.nodes[1]!.config).toMatchObject({ limitPerSec: 5_000_000 });
  });

  it('formatUsd compacto abrevia dezenas de milhares e milhões', () => {
    expect(formatUsd(89_000, 'pt-BR')).toBe('$89.000');
    expect(formatUsd(89_000, 'pt-BR', { compact: true })).toBe('$89 mil');
    expect(formatUsd(71_400, 'en', { compact: true })).toBe('$71k');
    expect(formatUsd(1_250_000, 'en', { compact: true })).toBe('$1.3M');
    expect(formatUsd(3274, 'pt-BR', { compact: true })).toBe('$3.274');
  });
});

describe('findHeadroom com teto de 20M', () => {
  it('um desenho que aguenta 1M mostra folga acima de 5×', () => {
    const graph: ArchitectureGraph = {
      nodes: [
        { id: 'c', type: 'client_web', label: 'C', position: { x: 0, y: 0 } },
        { id: 'cdn', type: 'cdn', label: 'CDN', replicas: 200, position: { x: 0, y: 0 }, config: { kind: 'cdn', hitRate: 100, ttlSeconds: 86_400, edgeRegions: 30 } },
      ],
      edges: [{ id: 'e', from: 'c', to: 'cdn', direction: 'forward' }],
      simulation: { running: false, speed: 1, traffic: 1, readRatio: 100, rps: 1_000_000 },
    };
    const h = findHeadroom(graph)!;
    expect(h.maxRps).toBeGreaterThan(5_000_000);
    expect(h.factor).toBeGreaterThan(5);
  });
});
