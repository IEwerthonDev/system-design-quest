import { describe, expect, it } from 'vitest';
import { healthTone, nodeHealth } from './node-health';

describe('vida do nó na horda (AD-116)', () => {
  it('fica cheia até 70 % de carga', () => {
    expect(nodeHealth({ utilization: 0, refused: 0 })).toBe(1);
    expect(nodeHealth({ utilization: 0.7, refused: 0 })).toBe(1);
  });

  it('cai até a metade conforme o nó chega na capacidade', () => {
    expect(nodeHealth({ utilization: 0.85, refused: 0 })).toBeCloseTo(0.75);
    expect(nodeHealth({ utilization: 1, refused: 0 })).toBeCloseTo(0.5);
    expect(nodeHealth({ utilization: 3, refused: 0 })).toBe(0.5);
  });

  it('abaixo da metade só quando recusa ou falha pedidos, e zera quando cai', () => {
    expect(nodeHealth({ utilization: 2, refused: 0.5 })).toBeCloseTo(0.25);
    expect(nodeHealth({ utilization: 0.4, refused: 0, failing: 0.2 })).toBeCloseTo(0.4);
    expect(nodeHealth({ utilization: 9, refused: 1 })).toBe(0.05);
    expect(nodeHealth({ utilization: 0.2, refused: 0, down: true })).toBe(0);
  });

  it('o conserto devolve a vida', () => {
    const before = nodeHealth({ utilization: 1.6, refused: 0.375 });
    const after = nodeHealth({ utilization: 0.6, refused: 0 });
    expect(before).toBeLessThan(0.5);
    expect(after).toBe(1);
  });

  it('cor: verde, âmbar, vermelho', () => {
    expect(healthTone(1)).toBe('ok');
    expect(healthTone(0.6)).toBe('warn');
    expect(healthTone(0.5)).toBe('hot');
  });
});
