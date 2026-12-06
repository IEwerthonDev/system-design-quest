import { describe, expect, it } from 'vitest';
import { normalizeGraph } from '../schema/normalize-graph';
import { findHeadroom } from '../simulation/headroom';
import { evaluateMission } from './evaluate-mission';
import { getMission, MISSION_FIXTURES } from './fichas';
import { statusHeadroom } from './mission-load';

const f1 = getMission('url-shortener')!;
const great = MISSION_FIXTURES['url-shortener/great']!;
const fmt = (n: number) => new Intl.NumberFormat('pt-BR').format(n);

describe('linha de status e meta de capacidade usam a mesma fonte (MISSOES-V2 §2.5, §5.4)', () => {
  it('F1, desenho ótimo: status e meta "Aguentar o link espalhado" dão o mesmo teto e o mesmo gargalo', () => {
    const status = statusHeadroom(great, f1)!;
    const live = evaluateMission(f1, great).steps.find((s) => s.id === f1.steps.at(-1)!.id)!.live;
    expect(live).toContain(`Aguenta ${fmt(status.maxRps)} de ${fmt(f1.workload.totalRps)} RPS`);
    expect(live).toContain(`gargalo: ${status.bottleneckLabel}`);
    expect(status.currentRps).toBe(f1.workload.totalRps);
  });

  it('numa missão v2 a carga e o mix do slider do jogador não mudam o teto do status', () => {
    const otherMix = { ...great, simulation: { ...great.simulation!, readRatio: 50, rps: 300 } };
    expect(statusHeadroom(otherMix, f1)).toEqual(statusHeadroom(great, f1));
  });

  it('fora de missão v2 continua usando a carga e o mix do jogador', () => {
    expect(statusHeadroom(great, null)).toEqual(findHeadroom(normalizeGraph(great)));
    expect(statusHeadroom(great, null)!.bottleneckLabel).not.toBe(statusHeadroom(great, f1)!.bottleneckLabel);
  });

  it('desenho vazio não tem teto', () => {
    expect(statusHeadroom({ nodes: [], edges: [] }, f1)).toBeNull();
  });
});
