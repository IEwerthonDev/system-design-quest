import { describe, expect, it } from 'vitest';
import { clearOfText } from './stage-fit';

describe('clearOfText (nós do palco da home não cobrem o texto)', () => {
  const size: [number, number] = [930, 560];
  const web = { x: 0, y: 230, w: 120, h: 40 };
  const cache = { x: 760, y: 0, w: 170, h: 60 };
  const lede = { x: 54, y: 380, w: 520, h: 140 };
  const h1 = { x: 54, y: 150, w: 760, h: 200 };

  it('nó na altura do parágrafo encolhe o palco até começar depois dele', () => {
    const g = clearOfText({ s: 0.86, tx: 440, ty: 220 }, size, [web, cache], [lede]);
    const webLeft = g.tx + web.x * g.s;
    expect(webLeft).toBeGreaterThanOrEqual(54 + 520 + 24 - 0.5);
    expect(g.tx + size[0] * g.s).toBeCloseTo(440 + size[0] * 0.86, 5);
    expect(g.s).toBeLessThan(0.86);
  });

  it('título acima dos nós (sem nó na mesma altura) não encolhe nada', () => {
    const g = clearOfText({ s: 0.86, tx: 440, ty: 400 }, size, [web], [{ ...h1, y: 100, h: 200 }]);
    expect(g).toEqual({ s: 0.86, tx: 440, ty: 400 });
  });

  it('sem sobreposição nada muda; bloco escondido (0×0) é ignorado', () => {
    const start = { s: 0.7, tx: 700, ty: 220 };
    expect(clearOfText(start, size, [web, cache], [lede, { x: 0, y: 0, w: 0, h: 0 }])).toEqual(start);
  });
});
