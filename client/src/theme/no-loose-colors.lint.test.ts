import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * AD-144 (no espírito do DESIGN.md §A.7): cor de marca só nasce em client/src/theme/. Fora dali, use
 * var(--g-…) ou color-mix(in srgb, var(--g-…) N%, transparent); um hex ou rgba com canal de marca não segue a paleta.
 */
const SRC = path.resolve(__dirname, '..');

/** Exceções declaradas: a landing fica na Ametista por enquanto; o papel do post-it é fixo (AD-136). */
const EXCEPTIONS = ['theme/', 'landing/', 'blueprint/notes-layer.ts'];

const HEX = /(?<![\w&/-])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi;
/** rgb()/rgba() com números; preto e branco puros (sombra, brilho de efeito) não são cor de marca. */
const RGB = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return files(full);
    return /\.(ts|css)$/.test(e.name) && !/\.test\.ts$/.test(e.name) && !e.name.endsWith('.d.ts') ? [full] : [];
  });
}

function looseColors(source: string): string[] {
  const found: string[] = [];
  for (const line of source.split('\n')) {
    for (const m of line.matchAll(HEX)) found.push(m[0]);
    for (const m of line.matchAll(RGB)) {
      const ch = [m[1], m[2], m[3]].map(Number);
      const neutral = ch.every((c) => c === 0) || ch.every((c) => c === 255);
      if (!neutral) found.push(m[0]);
    }
  }
  return found;
}

describe('cores soltas fora de client/src/theme (AD-144)', () => {
  it('o detector pega hex e rgba de marca e deixa passar token, color-mix, sombra preta e âncora', () => {
    expect(looseColors("a { color: #c493ea; background: rgba(196, 147, 234, 0.2); border-color: #fff }")).toEqual(['#c493ea', '#fff', 'rgba(196, 147, 234']);
    expect(looseColors("a { color: var(--g-arcane); background: color-mix(in srgb, var(--g-abyss) 60%, transparent); box-shadow: 0 4px 8px rgba(0, 0, 0, .4) }")).toEqual([]);
    expect(looseColors("location.hash = '#sdq1.abc'; const id = `${a}#${b}`; url('/x#add')")).toEqual([]);
  });

  it('nenhum arquivo do cliente fora das exceções tem hex ou rgba de marca', () => {
    const offenders: string[] = [];
    for (const file of files(SRC)) {
      const rel = path.relative(SRC, file).split(path.sep).join('/');
      if (EXCEPTIONS.some((ex) => (ex.endsWith('/') ? rel.startsWith(ex) : rel === ex))) continue;
      const found = looseColors(readFileSync(file, 'utf8'));
      if (found.length) offenders.push(`${rel}: ${found.join(', ')}`);
    }
    expect(offenders).toEqual([]);
  });
});
