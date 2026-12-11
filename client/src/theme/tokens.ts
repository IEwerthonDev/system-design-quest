import type { ComponentCategory, RuneRarity } from '@sdq/shared';
import { CATEGORY_RARITY } from '@sdq/shared';
import { DEFAULT_PALETTE, PALETTES, type ColorToken } from './palettes';

/** Referência CSS a um token de cor: segue a paleta ativa (AD-144). */
export const cssVar = (token: ColorToken): string => `var(--g-${token})`;

/**
 * Tinta do SVG e de estilos montados em JS, como valores CSS que seguem a paleta.
 * Aplique por `style` (`el.style.stroke = …`), nunca por atributo de apresentação: atributo não resolve `var()`.
 */
export const SDQ_PAINT = {
  bg: cssVar('abyss'),
  bgSurface: cssVar('stone'),
  text: cssVar('bone'),
  textMuted: cssVar('ash'),
  textSubtle: cssVar('dust'),
  accent: cssVar('arcane'),
  accentHi: cssVar('arcane-hi'),
  lineRune: cssVar('line-rune'),
  edgeStroke: 'var(--sdq-edge-stroke)',
  success: cssVar('ok'),
  warning: cssVar('warn'),
  danger: cssVar('hot'),
} as const;

export const RARITY_COLORS: Readonly<Record<RuneRarity, string>> = {
  normal: cssVar('normal'),
  magic: cssVar('magic'),
  rare: cssVar('rare'),
  unique: cssVar('unique'),
};

/** One category → colour (a rarity token) for palette, node cards and minimaps. */
export function categoryColor(category: ComponentCategory): string {
  return RARITY_COLORS[CATEGORY_RARITY[category]];
}

/**
 * Valor concreto de um token na paleta ativa, para o que sai da página (SVG baixado, canvas 2D).
 * Sem estilo calculado (jsdom, nó solto), cai na Ametista.
 */
export function resolveToken(token: ColorToken, el: Element | null = typeof document === 'undefined' ? null : document.documentElement): string {
  const computed = el && typeof getComputedStyle === 'function' ? getComputedStyle(el).getPropertyValue(`--g-${token}`).trim() : '';
  return computed || PALETTES[DEFAULT_PALETTE].colors[token];
}

export { CATEGORY_RARITY };
