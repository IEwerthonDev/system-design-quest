import { describe, expect, it } from 'vitest';
import { BOONS, CURSES } from '@sdq/shared';
import { CATALOG_EN } from './catalog-en';
import { MISSION_UI_EN } from './catalog-mission';
import { ROGUE_UI_EN } from './catalog-rogue';
import { ROGUE_END_EN } from './catalog-rogue-end';
import { ROGUE_SCREENS_EN, ROGUE_SCREENS_PT_BR } from './catalog-rogue-screens';

describe('Ultimato screen strings', () => {
  it('PT and EN have the same keys, none empty, and the same placeholders', () => {
    expect(Object.keys(ROGUE_SCREENS_EN).sort()).toEqual(Object.keys(ROGUE_SCREENS_PT_BR).sort());
    const vars = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
    for (const [key, pt] of Object.entries(ROGUE_SCREENS_PT_BR)) {
      const en = ROGUE_SCREENS_EN[key]!;
      expect(pt.trim(), key).not.toBe('');
      expect(en.trim(), key).not.toBe('');
      expect(vars(en), key).toEqual(vars(pt));
    }
  });

  it('never shadows another catalog', () => {
    for (const key of Object.keys(ROGUE_SCREENS_EN)) {
      expect(key in CATALOG_EN || key in MISSION_UI_EN || key in ROGUE_UI_EN || key in ROGUE_END_EN, key).toBe(false);
    }
  });

  it('Bênçãos (T30): every boon, family, rarity and duration has its text in PT and EN', () => {
    for (const b of BOONS) {
      for (const field of [b.namePt, b.nameEn, b.textPt, b.textEn, b.lessonPt, b.lessonEn]) expect(field.trim(), b.id).not.toBe('');
      expect(b.namePt === b.nameEn && b.textPt === b.textEn, b.id).toBe(false);
      for (const key of [`rogueScreen.boonFamily.${b.family}`, `rogueScreen.rarity.${b.rarity}`]) {
        expect(ROGUE_SCREENS_PT_BR[key], key).toBeTruthy();
        expect(ROGUE_SCREENS_EN[key], key).toBeTruthy();
      }
      if (b.useful !== 'rune') expect(ROGUE_SCREENS_EN[`rogueScreen.boon.useful.${b.useful}`], b.useful).toBeTruthy();
    }
    for (const c of CURSES) expect(ROGUE_SCREENS_EN[`rogueScreen.family.${c.family}`], c.family).toBeTruthy();
    expect(ROGUE_END_EN['ach.rogue_ascetic.name']).toBe('Ascetic');
  });
});
