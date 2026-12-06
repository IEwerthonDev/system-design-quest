import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOG_EN } from './catalog-en';
import { CATALOG_PT_BR } from './catalog-pt-BR';
import { MISSION_UI_EN, MISSION_UI_PT_BR } from './catalog-mission';
import { ROGUE_UI_EN, ROGUE_UI_PT_BR } from './catalog-rogue';
import { ROGUE_END_EN, ROGUE_END_PT_BR } from './catalog-rogue-end';
import { ROGUE_SCREENS_EN, ROGUE_SCREENS_PT_BR } from './catalog-rogue-screens';

const EN: Record<string, string> = { ...CATALOG_EN, ...MISSION_UI_EN, ...ROGUE_UI_EN, ...ROGUE_END_EN, ...ROGUE_SCREENS_EN };
const PT: Record<string, string> = { ...CATALOG_PT_BR, ...MISSION_UI_PT_BR, ...ROGUE_UI_PT_BR, ...ROGUE_END_PT_BR, ...ROGUE_SCREENS_PT_BR };
const isRogue = (key: string): boolean => /^rogue/.test(key) || key.startsWith('ach.rogue_');
const vars = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.ts$/.test(name) && !/\.test\.ts$|test-helper/.test(name) ? [path] : [];
  });
}

describe('Ultimato strings across every catalog (T22, RG-11)', () => {
  it('every rogue* key exists in PT and EN, none empty, with the same placeholders', () => {
    const en = Object.keys(EN).filter(isRogue).sort();
    const pt = Object.keys(PT).filter(isRogue).sort();
    expect(en.length).toBeGreaterThan(200);
    expect(en).toEqual(pt);
    for (const key of en) {
      expect(EN[key]!.trim(), key).not.toBe('');
      expect(PT[key]!.trim(), key).not.toBe('');
      expect(vars(EN[key]!), key).toEqual(vars(PT[key]!));
    }
  });

  it('every literal rogue* key the client asks for resolves in both languages', () => {
    const used = new Set<string>();
    for (const file of sources(join(__dirname, '..'))) {
      for (const m of readFileSync(file, 'utf8').matchAll(/\b(?:t|tReplace)\(\s*'((?:rogue|ach\.rogue_)[^']*)'/g)) used.add(m[1]!);
    }
    expect(used.size).toBeGreaterThan(100);
    for (const key of used) {
      expect(EN[key], `${key} (EN)`).toBeTruthy();
      expect(PT[key], `${key} (PT)`).toBeTruthy();
    }
  });
});
