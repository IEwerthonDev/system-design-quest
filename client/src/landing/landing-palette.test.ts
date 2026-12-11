import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PALETTE_IDS, PALETTES } from '../theme/palettes';

/** AD-148: a landing segue a paleta. O fundo mais escuro (--g-void) só escurece paleta escura. */
const css = readFileSync(path.resolve(__dirname, 'landing.css'), 'utf8');
const globalCss = readFileSync(path.resolve(__dirname, '../theme/global.css'), 'utf8');
const LIGHT = PALETTE_IDS.filter((id) => PALETTES[id].scheme === 'light').sort();
const listed = (rule: string): string[] => [...rule.matchAll(/data-palette='([a-z]+)'/g)].map((m) => m[1]!).sort();

describe('landing segue a paleta (AD-148)', () => {
  it('a lista de paletas claras do landing.css é a de palettes.ts', () => {
    const rule = /:root:is\(([^)]*\])\) #landing \{\s*--g-void: var\(--g-abyss\);/.exec(css);
    expect(rule).not.toBeNull();
    expect(listed(rule![1]!)).toEqual(LIGHT);
  });

  it('nas paletas claras o logo usa a versão com o nome em tinta escura', () => {
    const rule = /:root:is\(([^)]*\])\)\s*img\[src='\/brand\/logo-horizontal-compacto.svg'\] \{\s*content: url\('\/brand\/logo-horizontal-compacto-claro.svg'\);/.exec(globalCss);
    expect(rule).not.toBeNull();
    expect(listed(rule![1]!)).toEqual(LIGHT);
  });

  it('nenhuma cor fixa: tudo sai de var(--g-…)', () => {
    expect(css.match(/#[0-9a-f]{3,8}\b/gi) ?? []).toEqual([]);
    expect(css.match(/rgba?\(/g) ?? []).toEqual([]);
  });
});
