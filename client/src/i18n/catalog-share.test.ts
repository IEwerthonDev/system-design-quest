import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SHARE_UI_EN, SHARE_UI_PT_BR } from './catalog-share';
import { t } from './t';

const vars = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.ts$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
  });
}

describe('short design link strings (AD-125)', () => {
  it('PT and EN have the same keys, none empty, with the same placeholders', () => {
    expect(Object.keys(SHARE_UI_EN).sort()).toEqual(Object.keys(SHARE_UI_PT_BR).sort());
    for (const key of Object.keys(SHARE_UI_EN)) {
      expect(SHARE_UI_EN[key]!.trim(), key).not.toBe('');
      expect(SHARE_UI_PT_BR[key]!.trim(), key).not.toBe('');
      expect(vars(SHARE_UI_EN[key]!), key).toEqual(vars(SHARE_UI_PT_BR[key]!));
    }
  });

  it('every shareLink.* key the client asks for resolves in both languages', () => {
    const used = new Set<string>();
    for (const file of sources(join(__dirname, '..'))) {
      for (const m of readFileSync(file, 'utf8').matchAll(/\b(?:t|tReplace)\(\s*'(shareLink\.[^']*)'/g)) used.add(m[1]!);
    }
    expect(used.size).toBeGreaterThan(10);
    for (const key of used) {
      expect(t(key, 'en'), key).not.toBe(key);
      expect(t(key, 'pt-BR'), key).not.toBe(key);
    }
  });

  it('every notes.* key the client asks for resolves in both languages (AD-126)', () => {
    const used = new Set<string>();
    for (const file of sources(join(__dirname, '..'))) {
      for (const m of readFileSync(file, 'utf8').matchAll(/\b(?:t|tReplace)\(\s*'(notes\.[^']*)'/g)) used.add(m[1]!);
      for (const m of readFileSync(file, 'utf8').matchAll(/labelKey: '(notes\.[^']*)'/g)) used.add(m[1]!);
    }
    expect(used.size).toBeGreaterThan(15);
    for (const key of used) {
      expect(t(key, 'en'), key).not.toBe(key);
      expect(t(key, 'pt-BR'), key).not.toBe(key);
    }
  });
});
