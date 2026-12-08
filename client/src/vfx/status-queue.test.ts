import { describe, expect, it } from 'vitest';
import { createStatusQueue } from './status-queue';

function harness() {
  let clock = 0;
  const timers: { at: number; fn: () => void; id: number }[] = [];
  let seq = 0;
  const shown: string[] = [];
  let visible = false;
  const q = createStatusQueue(
    { show: (text: string) => ((visible = true), shown.push(text)), hide: () => (visible = false) },
    {
      now: () => clock,
      setTimeout: (fn, ms) => {
        const id = ++seq;
        timers.push({ at: clock + ms, fn, id });
        return id;
      },
      clearTimeout: (id) => {
        const i = timers.findIndex((t) => t.id === id);
        if (i >= 0) timers.splice(i, 1);
      },
      readMs: () => 4000,
      minMs: 2000,
    },
  );
  const advance = (ms: number): void => {
    const end = clock + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers[0];
      if (!next || next.at > end) break;
      timers.shift();
      clock = next.at;
      next.fn();
    }
    clock = end;
  };
  return { q, shown, advance, visible: () => visible };
}

describe('status-queue', () => {
  it('o que chega logo depois espera a vez em vez de cobrir o texto anterior', () => {
    const h = harness();
    h.q.announce('Onda 3 limpa.', 'good');
    h.q.announce('Relíquia ganha: Disjuntor.', 'good');
    expect(h.shown).toEqual(['Onda 3 limpa.']);
    h.advance(1999);
    expect(h.shown).toEqual(['Onda 3 limpa.']);
    h.advance(1);
    expect(h.shown).toEqual(['Onda 3 limpa.', 'Relíquia ganha: Disjuntor.']);
    h.advance(3999);
    expect(h.visible()).toBe(true);
    h.advance(1);
    expect(h.visible()).toBe(false);
  });

  it('depois do tempo mínimo o texto novo entra na hora', () => {
    const h = harness();
    h.q.announce('A', 'info');
    h.advance(2500);
    h.q.announce('B', 'bad');
    expect(h.shown).toEqual(['A', 'B']);
  });

  it('um aviso que deixou de valer sai da linha e da fila na hora (o nó esfriou)', () => {
    const h = harness();
    h.q.announce('Atenção: App Server no limite.', 'bad');
    h.advance(300);
    h.q.retract('Atenção: App Server no limite.');
    expect(h.visible()).toBe(false);
    h.q.announce('A', 'info');
    h.q.announce('Atenção: SQL no limite.', 'bad');
    h.q.retract('Atenção: SQL no limite.');
    h.advance(10_000);
    expect(h.shown).toEqual(['Atenção: App Server no limite.', 'A']);
  });

  it('notícia da onda que ainda espera dá lugar à mais nova: o resultado não atrasa a maldição e a relíquia', () => {
    const h = harness();
    h.q.announce('Onda 2 chegando.', 'info', 'wave');
    h.q.announce('Pico de tráfego.', 'info', 'wave');
    h.q.announce('Onda 2 limpa.', 'good', 'wave');
    h.q.announce('Maldição marcou SQL.', 'bad');
    h.advance(2000);
    expect(h.shown.at(-1)).toBe('Onda 2 limpa.');
    h.advance(2000);
    expect(h.shown).toEqual(['Onda 2 chegando.', 'Onda 2 limpa.', 'Maldição marcou SQL.']);
  });

  it('fila curta: com muita coisa de uma vez, as mais antigas da espera saem', () => {
    const h = harness();
    for (const x of ['A', 'B', 'C', 'D', 'E']) h.q.announce(x, 'info');
    h.advance(10_000);
    expect(h.shown).toEqual(['A', 'C', 'D', 'E']);
  });
});
