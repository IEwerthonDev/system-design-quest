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

describe('linha de status x cartões do desenho', () => {
  const canvas = box(320, 148, 1088, 852);
  const status = box(332, 748, 688, 784);

  it('sem cartão embaixo fica onde estava', () => {
    expect(placeStatus(canvas, status, [], undefined, [box(551, 290, 687, 400)])).toBeNull();
  });

  it('cartão à direita com espaço: a linha termina antes dele', () => {
    const place = placeStatus(canvas, status, [], undefined, [box(560, 600, 700, 760)]);
    expect(place).toEqual({ maxWidth: 220 });
  });

  it('cartão por cima da base da linha (desktop, fase 4 do chefe): a linha encolhe e termina antes dele', () => {
    const bossBar = box(562, 156, 1122, 234);
    const cards = [box(551, 290, 687, 395), box(551, 597, 687, 760), box(705, 597, 841, 760)];
    expect(placeStatus(canvas, status, [bossBar], undefined, cards)).toEqual({ maxWidth: 211 });
  });

  it('sem espaço à esquerda dos cartões: a linha sobe acima deles e fica abaixo da barra do chefe', () => {
    const bossBar = box(562, 156, 1122, 234);
    const cards = [box(450, 290, 587, 395), box(450, 597, 587, 760), box(605, 597, 741, 760)];
    const place = placeStatus(canvas, status, [bossBar], undefined, cards);
    expect(place).toEqual({ bottom: canvas.bottom - 597 + 8 });
    const bottom = canvas.bottom - place!.bottom!;
    const placed = box(status.left, bottom - (status.bottom - status.top), status.right, bottom);
    for (const c of [...cards, bossBar]) expect(placed.left < c.right && c.left < placed.right && placed.top < c.bottom && c.top < placed.bottom).toBe(false);
  });

  it('desenho que enche o canvas: não há lugar livre, a linha nunca vai para baixo de um cartão flutuante', () => {
    const cards = [box(320, 148, 1088, 852)];
    expect(placeStatus(canvas, status, [], undefined, cards)).toBeNull();
  });
});
