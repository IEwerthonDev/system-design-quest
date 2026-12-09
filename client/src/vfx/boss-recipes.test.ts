import { beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../i18n/locale';
import { createEffectsDirector } from './effects-director';
import { createFakeStage, fakeEdge, fakeNode } from './fake-stage';
import type { FxEvent } from './fx-events';

const client = fakeNode('client', 0, { source: true, school: 'client' });
const app = fakeNode('app', 300);

function setup(opts: { reduced?: boolean; off?: boolean } = {}) {
  let clock = 0;
  const stage = createFakeStage([client, app], [fakeEdge('e1', client, app)]);
  const director = createEffectsDirector({ stage, quality: opts.off ? 'off' : 'high', reduced: () => opts.reduced ?? false, now: () => clock, frame: null, random: () => 0.5 });
  const advance = (ms: number): void => {
    for (let left = ms; left > 0; left -= 16) {
      clock += Math.min(16, left);
      director.tick();
    }
  };
  return { stage, director, advance };
}

const fight: FxEvent[] = [
  { kind: 'boss.entered', name: 'Black Friday', epithet: 'O pico de tráfego que devora servidores' },
  { kind: 'boss.phase', index: 1, total: 4, name: 'Primeiras ofertas', multiplier: 1.5 },
  { kind: 'boss.warning', index: 2, name: 'Meia-noite', multiplier: 2, inSec: 3 },
  { kind: 'boss.strain', seconds: 2, of: 3, nodeId: 'app', label: 'App Server' },
  { kind: 'boss.prevailed', name: 'Black Friday', phase: 'Meia-noite', nodeId: 'app', label: 'App Server' },
];

describe('efeitos da luta de chefe (AD-117)', () => {
  beforeEach(() => {
    localStorage.clear();
    setLocale('pt-BR');
  });

  it('entrada, fases, aviso, aperto e derrota têm efeito e as mesmas palavras na linha de status', () => {
    const { stage, director, advance } = setup();
    for (const e of fight) {
      director.emit(e);
      advance(2000);
    }
    expect(stage.motions.map((m) => m.name)).toEqual(expect.arrayContaining(['vignette', 'ring', 'tremor', 'strike']));
    expect(stage.said.map((s) => s.text)).toEqual([
      'Chefe: Black Friday. O pico de tráfego que devora servidores.',
      'Fase 2 de 4: Primeiras ofertas, ×1,5 do tráfego.',
      'Atenção: Meia-noite em 3 s, ×2 do tráfego.',
      'App Server está cedendo: 2 de 3 s.',
      'Black Friday venceu na fase Meia-noite: App Server cedeu.',
    ]);
    expect(stage.said.every((s) => s.topic === 'boss')).toBe(true);
  });

  it('a vitória varre o canvas com ouro e diz que o chefe caiu', () => {
    const { stage, director, advance } = setup();
    director.emit({ kind: 'boss.slain', name: 'Black Friday' });
    advance(500);
    expect(stage.motions.map((m) => m.name)).toContain('sweep');
    expect(director.state().particles).toBeGreaterThan(0);
    expect(stage.said.at(-1)).toEqual({ text: 'Chefe derrotado: Black Friday.', tone: 'good', topic: 'boss' });
  });

  it('com movimento reduzido ou efeitos desligados nada se mexe e as palavras ficam', () => {
    for (const opts of [{ reduced: true }, { off: true }]) {
      const { stage, director, advance } = setup(opts);
      for (const e of [...fight, { kind: 'boss.slain', name: 'Black Friday' } as FxEvent]) {
        director.emit(e);
        advance(2000);
      }
      expect(stage.motions).toEqual([]);
      expect(director.state().particles).toBe(0);
      expect(stage.said).toHaveLength(fight.length + 1);
    }
  });
});
