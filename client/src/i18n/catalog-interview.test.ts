import { describe, expect, it } from 'vitest';
import { CATALOG_EN } from './catalog-en';
import { MISSION_UI_EN } from './catalog-mission';
import { INTERVIEW_UI_EN, INTERVIEW_UI_PT_BR } from './catalog-interview';
import { t } from './t';

describe('interview mode strings (AD-066)', () => {
  it('PT and EN have the same keys, none empty, and the same placeholders', () => {
    expect(Object.keys(INTERVIEW_UI_EN).sort()).toEqual(Object.keys(INTERVIEW_UI_PT_BR).sort());
    const vars = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
    for (const [key, pt] of Object.entries(INTERVIEW_UI_PT_BR)) {
      const en = INTERVIEW_UI_EN[key]!;
      expect(pt.trim(), key).not.toBe('');
      expect(en.trim(), key).not.toBe('');
      expect(vars(en), key).toEqual(vars(pt));
    }
  });

  it('never shadows a shared key, never says Speedrun, and resolves through t()', () => {
    for (const key of Object.keys(INTERVIEW_UI_EN)) expect(key in CATALOG_EN || key in MISSION_UI_EN, key).toBe(false);
    for (const text of [...Object.values(INTERVIEW_UI_EN), ...Object.values(INTERVIEW_UI_PT_BR)]) expect(text).not.toMatch(/speedrun|ranking/i);
    expect(t('interview.action', 'pt-BR')).toBe('Entrevista · 45 min');
    expect(t('interview.action', 'en')).toBe('Interview · 45 min');
  });
});
