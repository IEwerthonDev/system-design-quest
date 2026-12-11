import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio, CVD_KINDS, oklabDistance } from './color-math';
import { HIGH_CONTRAST_PALETTE, PALETTE_IDS, PALETTES, paletteColors, paletteCss, type ColorToken } from './palettes';

const SURFACES: ColorToken[] = ['crypt', 'stone', 'stone-hi'];
/** Tudo que vira texto: corpo, legenda, link, nome de runa por raridade, destaque de tipo. */
const TEXT: ColorToken[] = ['bone', 'ash', 'dust', 'arcane', 'normal', 'magic', 'rare', 'unique', 'kind'];
const STATES = ['ok', 'warn', 'hot'] as const;
const PAIRS = [
  ['ok', 'warn'],
  ['ok', 'hot'],
  ['warn', 'hot'],
] as const;

const COMBOS = PALETTE_IDS.flatMap((id) => [
  [id, false],
  [id, true],
] as const);

describe.each(COMBOS)('paleta %s, estados daltônicos %s', (id, cvd) => {
  const c = paletteColors(id, cvd);

  it.each(TEXT)('texto %s tem contraste ≥ 4,5:1 sobre crypt, stone e stone-hi', (token) => {
    for (const bg of SURFACES) expect(contrastRatio(c[token], c[bg]), `${token} sobre ${bg}`).toBeGreaterThanOrEqual(4.5);
  });

  it('texto sobre seleção, ação principal e faixa de incidente tem ≥ 4,5:1', () => {
    expect(contrastRatio(c.bone, c['arcane-night'])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.bone, c['arcane-fill'])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.bone, c['hot-night'])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.ink, c.parchment)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.ink, c['parchment-hi'])).toBeGreaterThanOrEqual(4.5);
  });

  it('borda de controle (line-rune) tem ≥ 3:1 sobre todas as superfícies', () => {
    for (const bg of ['abyss', ...SURFACES] as ColorToken[]) expect(contrastRatio(c['line-rune'], c[bg]), bg).toBeGreaterThanOrEqual(3);
  });

  it('ok, aviso e gargalo têm ≥ 3:1 sobre stone', () => {
    for (const s of STATES) expect(contrastRatio(c[s], c.stone), s).toBeGreaterThanOrEqual(3);
  });

  it('tinta (ink) sobre ok, aviso e gargalo, como no botão Parar a horda, tem ≥ 4,5:1', () => {
    for (const s of STATES) expect(contrastRatio(c.ink, c[s]), s).toBeGreaterThanOrEqual(4.5);
  });

  it('ok, aviso e gargalo ficam a ≥ 15 em OKLab na visão típica', () => {
    for (const [a, b] of PAIRS) expect(oklabDistance(c[a], c[b]), `${a}–${b}`).toBeGreaterThanOrEqual(15);
  });

  it.runIf(cvd)('com estados daltônicos, ficam a ≥ 10 em protanopia, deuteranopia e tritanopia', () => {
    for (const kind of CVD_KINDS) for (const [a, b] of PAIRS) expect(oklabDistance(c[a], c[b], kind), `${kind} ${a}–${b}`).toBeGreaterThanOrEqual(10);
  });
});

describe('paletas (AD-144)', () => {
  it('Vigília já nasce com o trio seguro para daltonismo', () => {
    const v = PALETTES.vigil;
    expect({ ok: v.colors.ok, warn: v.colors.warn, hot: v.colors.hot }).toEqual(v.cvdStates);
  });

  it('Obsidiana é alto contraste: texto ≥ 7:1 e borda ≥ 4,5:1', () => {
    const c = PALETTES[HIGH_CONTRAST_PALETTE].colors;
    for (const token of TEXT) for (const bg of SURFACES) expect(contrastRatio(c[token], c[bg])).toBeGreaterThanOrEqual(7);
    for (const bg of SURFACES) expect(contrastRatio(c['line-rune'], c[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it('Pergaminho é clara e as outras são escuras', () => {
    expect(PALETTE_IDS.filter((id) => PALETTES[id].scheme === 'light')).toEqual(['parchment']);
  });

  it('palettes.css é exatamente o que palettes.ts gera (fonte única; rode npm run palettes:css)', () => {
    const css = readFileSync(path.resolve(__dirname, 'palettes.css'), 'utf8');
    expect(css).toBe(paletteCss());
  });

  it('o CSS gerado tem um bloco por paleta, o modo daltônico em cada uma, a escolha automática e forced-colors', () => {
    const css = paletteCss();
    for (const id of PALETTE_IDS.filter((p) => p !== 'amethyst')) {
      expect(css).toContain(`:root[data-palette='${id}']:not([data-route='landing'])`);
      expect(css).toContain(`:root[data-palette='${id}'][data-states='cvd']:not([data-route='landing'])`);
    }
    expect(css).toContain(":root[data-states='cvd']:not([data-route='landing'])");
    expect(css).toMatch(/@media \(prefers-contrast: more\) \{\n {2}:root:not\(\[data-palette\]\)/);
    expect(css).toMatch(/@media \(forced-colors: active\)[\s\S]*--g-abyss: Canvas !important/);
  });
});
