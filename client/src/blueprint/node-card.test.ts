import { describe, expect, it } from 'vitest';
import { cardLine, cardLineParts } from './node-card';

describe('linha compacta do cartão no toque', () => {
  it('vazão e latência em pedaços separados, latência sem rótulo para caber no cartão', () => {
    expect(cardLineParts({ inRps: 2500, outRps: 2500 }, 612)).toEqual({ rps: '2.500/s', latency: '612 ms' });
    expect(cardLineParts({ inRps: 1768, outRps: 1768 }, 2.04)).toEqual({ rps: '1.768/s', latency: '2.0 ms' });
  });

  it('fonte de tráfego mostra só a saída, sem latência', () => {
    expect(cardLineParts({ inRps: 0, outRps: 42000 }, 3, true)).toEqual({ rps: '42.000/s', latency: null });
    expect(cardLineParts(null, null)).toEqual({ rps: '—', latency: null });
  });

  it('a frase inteira (dica do cartão) mantém o rótulo da latência', () => {
    expect(cardLine({ inRps: 12800, outRps: 12800 }, 612)).toBe('12.800/s · lat. 612 ms');
  });
});
