import { describe, expect, it } from 'vitest';
import { CATALOG_EN } from './catalog-en';
import { MISSION_UI_EN } from './catalog-mission';
import { ROGUE_UI_EN, ROGUE_UI_PT_BR } from './catalog-rogue';
import { t } from './t';

describe('Ultimato strings', () => {
  it('PT and EN have the same keys, none empty, and the same placeholders', () => {
    expect(Object.keys(ROGUE_UI_EN).sort()).toEqual(Object.keys(ROGUE_UI_PT_BR).sort());
    for (const [key, pt] of Object.entries(ROGUE_UI_PT_BR)) {
      const en = ROGUE_UI_EN[key]!;
      expect(pt.trim(), key).not.toBe('');
      expect(en.trim(), key).not.toBe('');
      const vars = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
      expect(vars(en), key).toEqual(vars(pt));
    }
  });

  it('never shadows a shared catalog key and resolves through t()', () => {
    for (const key of Object.keys(ROGUE_UI_EN)) {
      expect(key in CATALOG_EN || key in MISSION_UI_EN, key).toBe(false);
    }
    expect(t('rogue.startWave', 'pt-BR')).toBe('Iniciar onda');
    expect(t('rogue.startWave', 'en')).toBe('Start wave');
  });
});
