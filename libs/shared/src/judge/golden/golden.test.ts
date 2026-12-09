import { describe, expect, it } from 'vitest';
import baseline from './baseline.json';
import { belowBaseline, GOLDEN_CASES, runGolden, type GoldenBaseline } from './index';
import { MISSIONS } from '../../missions/fichas';
import { JUDGE_VERSION } from '../mission-goals';

describe('golden set do juiz (AD-131)', { timeout: 20_000 }, () => {
  const { outcomes, summary } = runGolden(GOLDEN_CASES);

  it('tem de 8 a 12 desenhos rotulados por missão e os 21 adversariais da auditoria', () => {
    for (const m of MISSIONS) {
      const n = GOLDEN_CASES.filter((c) => c.missionId === m.id).length;
      expect(n, m.id).toBeGreaterThanOrEqual(8);
      expect(n, m.id).toBeLessThanOrEqual(12);
    }
    const audit = GOLDEN_CASES.filter((c) => c.source.startsWith('audit-')).map((c) => Number(c.source.slice(6)));
    expect(audit.sort((a, b) => a - b)).toEqual(Array.from({ length: 21 }, (_, i) => i + 1));
    expect(new Set(GOLDEN_CASES.map((c) => c.id)).size).toBe(GOLDEN_CASES.length);
  });

  it('nunca fica abaixo do baseline gravado (catraca)', () => {
    expect(baseline.judgeVersion).toBe(JUDGE_VERSION);
    expect(baseline.total).toBe(GOLDEN_CASES.length);
    expect(belowBaseline(summary, baseline as GoldenBaseline)).toEqual([]);
  });

  it('nenhum desenho rotulado como não-PASS sai PASS, e todo ótimo sai PASS e selado', () => {
    for (const [i, c] of GOLDEN_CASES.entries()) {
      const o = outcomes[i]!;
      if (!c.expect.verdicts.includes('PASS')) expect(o.verdict, c.id).not.toBe('PASS');
      if (c.expect.sealed) expect(o.sealed, c.id).toBe(true);
    }
  });
});
