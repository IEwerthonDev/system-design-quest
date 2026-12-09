import { describe, expect, it } from 'vitest';
import { placeStatus, STATUS_MIN_WIDTH } from './status-placement';

const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });

describe('linha de status x cartões por cima do canvas', () => {
  const canvas = box(0, 100, 800, 700);

  it('sem cartão no caminho fica onde a folha de estilo põe', () => {
    expect(placeStatus(canvas, box(12, 560, 532, 630), [box(600, 100, 790, 200)])).toBeNull();
    expect(placeStatus(canvas, box(12, 560, 532, 630), [box(0, 0, 0, 0)])).toBeNull();
  });

  it('cartão à direita com espaço legível: a linha termina antes dele', () => {
    expect(placeStatus(canvas, box(12, 560, 532, 630), [box(400, 300, 790, 692)])).toEqual({ maxWidth: 380 });
  });

  it('cartão largo (em pé) ou espaço estreito: a linha sobe acima do cartão', () => {
    expect(placeStatus(canvas, box(8, 560, 392, 630), [box(12, 480, 388, 692)])).toEqual({ bottom: 228 });
    const narrow = 12 + STATUS_MIN_WIDTH;
    expect(placeStatus(canvas, box(12, 560, 532, 630), [box(narrow, 500, 790, 692)])).toEqual({ bottom: 208 });
  });
});
