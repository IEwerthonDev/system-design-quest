import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * AD-144, "Brilho suave": todo brilho colorido (sombra sem deslocamento, blur ≥ 6 px, cor de token) passa pela
 * força `--g-glow`, senão a opção não o alcança. A landing fica de fora (segue a paleta, AD-148, mas não as opções de exibição).
 */
const SRC = path.resolve(__dirname, '..');
const GLOW = /0 0 (\d+)px(?: \d+px)? color-mix\(in srgb, var\(--g-[a-z-]+\) ([^,]+),/g;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'landing' ? [] : files(full);
    return /\.(ts|css)$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [full] : [];
  });
}

describe('brilhos coloridos seguem "Brilho suave" (AD-144)', () => {
  it('nenhum brilho colorido com blur ≥ 6 px ignora --g-glow', () => {
    const loose: string[] = [];
    for (const file of files(SRC)) {
      const lines = readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, i) => {
        for (const m of line.matchAll(GLOW)) {
          if (Number(m[1]) >= 6 && !m[2]!.includes('var(--g-glow')) loose.push(`${path.relative(SRC, file)}:${i + 1} ${m[0]}`);
        }
      });
    }
    expect(loose).toEqual([]);
  });

  it('global.css define a força normal e a suave', () => {
    const css = readFileSync(path.join(SRC, 'theme/global.css'), 'utf8');
    expect(css).toMatch(/--g-glow: 1;/);
    expect(css).toMatch(/\[data-glow='soft'\][^{]*\{\s*--g-glow: 0\.\d+;/);
  });
});
