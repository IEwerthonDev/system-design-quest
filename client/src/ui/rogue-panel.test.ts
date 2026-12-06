import { afterEach, describe, expect, it } from 'vitest';
import { ROGUE_RULES_V3, ROGUE_START_GRAPH, runWave, type ActiveCurse } from '@sdq/shared';
import { setLocale } from '../i18n/locale';
import { bottleneckText } from './rogue-panel';

function wave(curses: ActiveCurse[]) {
  return runWave(ROGUE_START_GRAPH, { seed: 1234, round: 4, curses, relics: [], bonusCapUsd: 0 }, ROGUE_RULES_V3, { withBottleneck: true });
}

const INDEX: ActiveCurse = { curseId: 'missing_index', tier: 1, targetNodeId: 'sql', since: 2 };

describe('bottleneckText (Ultimato wave line)', () => {
  afterEach(() => setLocale('pt-BR'));

  it('no curse: only the drawing bottleneck', () => {
    setLocale('pt-BR');
    expect(bottleneckText(wave([]))).toBe('Gargalo: App Server.');
  });

  it('a curse that heats SQL: names the clean bottleneck, the curse and the node that took the hit', () => {
    setLocale('pt-BR');
    expect(bottleneckText(wave([INDEX]))).toBe(
      'Sem maldições, o gargalo é App Server. Nesta onda, com Índice esquecido, quem mais apanhou foi SQL.',
    );
  });

  it('English copy', () => {
    setLocale('en');
    const text = bottleneckText(wave([INDEX]))!;
    expect(text).toContain('Without curses, the bottleneck is App Server.');
    expect(text).toContain('SQL took the worst of it');
  });

  it('a mild peak (under 85 %) keeps the short line', () => {
    setLocale('pt-BR');
    const w = { ...wave([INDEX]), peakPct: 72 };
    expect(bottleneckText(w)).toBe('Gargalo: App Server.');
  });
});
