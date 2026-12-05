import type { ComponentCategory, RuneRarity } from '@sdq/shared';
import { CATEGORY_RARITY } from '@sdq/shared';

/** Runtime color tokens — keep in sync with `global.css` :root (Grimório v2, DESIGN §A.3). */
export const SDQ_COLORS = {
  bg: '#0a0810',
  bgElevated: '#120e18',
  bgSurface: '#1a1522',
  text: '#ede8f1',
  textMuted: '#b7aec2',
  textSubtle: '#998fa6',
  accent: '#c493ea',
  accentBorder: '#c493ea',
  border: '#3a3046',
  canvasBg: '#0a0810',
  canvasGrid: 'rgba(196, 147, 234, 0.08)',
  edgeStroke: 'rgba(237, 232, 241, 0.55)',
  success: '#4fd69c',
  warning: '#ff9f43',
  danger: '#ff5a6e',
} as const;

export const PARCHMENT = { fill: '#ede8f1', hover: '#ffffff', ink: '#0a0810' } as const;

export const STATE_COLORS = {
  ok: SDQ_COLORS.success,
  warn: SDQ_COLORS.warning,
  hot: SDQ_COLORS.danger,
} as const;

export const RARITY_COLORS: Readonly<Record<RuneRarity, string>> = {
  normal: '#d8d4e0',
  magic: '#8f9dff',
  rare: '#f0d264',
  unique: '#c8a15a',
};

/** One category → colour map for palette, node cards and 3D tint (via rarity). */
export function categoryColor(category: ComponentCategory): string {
  return RARITY_COLORS[CATEGORY_RARITY[category]];
}

export { CATEGORY_RARITY };
