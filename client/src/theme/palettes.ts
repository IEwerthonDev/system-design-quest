/**
 * Paletas do jogo (AD-144): fonte única das cores. `palettes.css` é gerado daqui
 * (`npm run palettes:css`) e `palettes.test.ts` garante que o arquivo bate com este módulo.
 */

export const PALETTE_IDS = ['amethyst', 'parchment', 'obsidian', 'vigil'] as const;
export type PaletteId = (typeof PALETTE_IDS)[number];

export const DEFAULT_PALETTE: PaletteId = 'amethyst';
/** Escolhida sozinha com `prefers-contrast: more` quando o jogador não escolheu nada. */
export const HIGH_CONTRAST_PALETTE: PaletteId = 'obsidian';

export const COLOR_TOKENS = [
  'abyss',
  'crypt',
  'stone',
  'stone-hi',
  'line-iron',
  'line-rune',
  'line-gold',
  'bone',
  'ash',
  'dust',
  'arcane',
  'arcane-hi',
  'arcane-fill',
  'arcane-night',
  'rune-node',
  'parchment',
  'parchment-hi',
  'ink',
  'normal',
  'magic',
  'rare',
  'unique',
  'ok',
  'warn',
  'kind',
  'hot',
  'hot-night',
] as const;
export type ColorToken = (typeof COLOR_TOKENS)[number];

export type StateColors = Readonly<{ ok: string; warn: string; hot: string }>;

export interface Palette {
  id: PaletteId;
  scheme: 'dark' | 'light';
  colors: Readonly<Record<ColorToken, string>>;
  /** Trio ok/aviso/gargalo seguro para daltonismo nesta paleta (`data-states="cvd"`). */
  cvdStates: StateColors;
}

/** Trio seguro sobre fundo escuro: azul / âmbar / magenta. */
const CVD_DARK: StateColors = { ok: '#3fb7ff', warn: '#ffb000', hot: '#ff4f9a' };

export const PALETTES: Readonly<Record<PaletteId, Palette>> = {
  amethyst: {
    id: 'amethyst',
    scheme: 'dark',
    colors: {
      abyss: '#0a0810',
      crypt: '#120e18',
      stone: '#1a1522',
      'stone-hi': '#231c2d',
      'line-iron': '#3a3046',
      'line-rune': '#7d6a92',
      'line-gold': '#6e5a33',
      bone: '#ede8f1',
      ash: '#b7aec2',
      dust: '#998fa6',
      arcane: '#c493ea',
      'arcane-hi': '#e2c9f7',
      'arcane-fill': '#6a2c8c',
      'arcane-night': '#3a1d4a',
      'rune-node': '#9b6bff',
      parchment: '#ede8f1',
      'parchment-hi': '#ffffff',
      ink: '#0a0810',
      normal: '#d8d4e0',
      magic: '#8f9dff',
      rare: '#f0d264',
      unique: '#c8a15a',
      ok: '#4fd69c',
      warn: '#ff9f43',
      kind: '#e3c27a',
      hot: '#ff5a6e',
      'hot-night': '#2a1420',
    },
    cvdStates: CVD_DARK,
  },
  parchment: {
    id: 'parchment',
    scheme: 'light',
    colors: {
      abyss: '#ebe2cd',
      crypt: '#f5eedd',
      stone: '#fbf7ec',
      'stone-hi': '#efe5cf',
      'line-iron': '#d3c5a6',
      'line-rune': '#85704f',
      'line-gold': '#a88a4e',
      bone: '#261c2e',
      ash: '#4a3f52',
      dust: '#5f5367',
      arcane: '#6a3590',
      'arcane-hi': '#4a1f6e',
      'arcane-fill': '#e2cdf0',
      'arcane-night': '#e9dbf3',
      'rune-node': '#7446c4',
      parchment: '#261c2e',
      'parchment-hi': '#0f0a14',
      ink: '#fbf7ec',
      normal: '#4a4452',
      magic: '#3443b8',
      rare: '#7d5f00',
      unique: '#83561a',
      ok: '#1b7a4c',
      warn: '#b36200',
      kind: '#74550f',
      hot: '#8a0d45',
      'hot-night': '#f5dcd9',
    },
    cvdStates: { ok: '#1b62b0', warn: '#b36200', hot: '#6b0f4f' },
  },
  obsidian: {
    id: 'obsidian',
    scheme: 'dark',
    colors: {
      abyss: '#000000',
      crypt: '#050505',
      stone: '#0f0f0f',
      'stone-hi': '#1c1c1c',
      'line-iron': '#6b6b6b',
      'line-rune': '#b8b8b8',
      'line-gold': '#c8a15a',
      bone: '#ffffff',
      ash: '#e8e8e8',
      dust: '#cfcfcf',
      arcane: '#e3c4ff',
      'arcane-hi': '#ffffff',
      'arcane-fill': '#5a1f7a',
      'arcane-night': '#3a1452',
      'rune-node': '#c7a6ff',
      parchment: '#ffffff',
      'parchment-hi': '#ffffff',
      ink: '#000000',
      normal: '#f0f0f0',
      magic: '#b3bcff',
      rare: '#ffe27a',
      unique: '#e6c27f',
      ok: '#5cf0a8',
      warn: '#ffb35c',
      kind: '#f5d68f',
      hot: '#ff7a8a',
      'hot-night': '#3a0d18',
    },
    cvdStates: { ok: '#5cc8ff', warn: '#ffc233', hot: '#ff6aab' },
  },
  vigil: {
    id: 'vigil',
    scheme: 'dark',
    colors: {
      abyss: '#070b10',
      crypt: '#0d131b',
      stone: '#131b25',
      'stone-hi': '#1b2531',
      'line-iron': '#2c3a4a',
      'line-rune': '#6d8299',
      'line-gold': '#6b5a35',
      bone: '#e6edf3',
      ash: '#afbdcb',
      dust: '#91a2b3',
      arcane: '#b9a6ff',
      'arcane-hi': '#dcd2ff',
      'arcane-fill': '#4b3a99',
      'arcane-night': '#262052',
      'rune-node': '#9d8cff',
      parchment: '#e6edf3',
      'parchment-hi': '#ffffff',
      ink: '#070b10',
      normal: '#d3dae2',
      magic: '#8fb0ff',
      rare: '#f0d264',
      unique: '#c8a15a',
      ok: CVD_DARK.ok,
      warn: CVD_DARK.warn,
      kind: '#e3c27a',
      hot: CVD_DARK.hot,
      'hot-night': '#2a1424',
    },
    cvdStates: CVD_DARK,
  },
};

export function isPaletteId(value: unknown): value is PaletteId {
  return typeof value === 'string' && (PALETTE_IDS as readonly string[]).includes(value);
}

/** Cores efetivas de uma paleta, com o trio daltônico quando ligado. */
export function paletteColors(id: PaletteId, cvd: boolean): Readonly<Record<ColorToken, string>> {
  const palette = PALETTES[id];
  return cvd ? { ...palette.colors, ...palette.cvdStates } : palette.colors;
}

/** Cores do sistema com `forced-colors: active` (o Windows de alto contraste manda). */
const FORCED: Readonly<Record<ColorToken, string>> = {
  abyss: 'Canvas',
  crypt: 'Canvas',
  stone: 'Canvas',
  'stone-hi': 'Canvas',
  'line-iron': 'GrayText',
  'line-rune': 'CanvasText',
  'line-gold': 'CanvasText',
  bone: 'CanvasText',
  ash: 'CanvasText',
  dust: 'CanvasText',
  arcane: 'LinkText',
  'arcane-hi': 'Highlight',
  'arcane-fill': 'Highlight',
  'arcane-night': 'Highlight',
  'rune-node': 'CanvasText',
  parchment: 'ButtonText',
  'parchment-hi': 'ButtonText',
  ink: 'ButtonFace',
  normal: 'CanvasText',
  magic: 'CanvasText',
  rare: 'CanvasText',
  unique: 'CanvasText',
  ok: 'CanvasText',
  warn: 'CanvasText',
  kind: 'CanvasText',
  hot: 'CanvasText',
  'hot-night': 'Canvas',
};

/** A landing segue fixa na Ametista (AD-144); o resto da página segue a escolha. */
const SCOPE = ":not([data-route='landing'])";

const decls = (colors: Partial<Record<ColorToken, string>>, important = false): string =>
  (Object.entries(colors) as [ColorToken, string][])
    .map(([token, value]) => `  --g-${token}: ${value}${important ? ' !important' : ''};`)
    .join('\n');

const states = (s: StateColors): Partial<Record<ColorToken, string>> => ({ ok: s.ok, warn: s.warn, hot: s.hot });

/** O CSS de `palettes.css`, inteiro. */
export function paletteCss(): string {
  const base = PALETTES[DEFAULT_PALETTE];
  const hc = PALETTES[HIGH_CONTRAST_PALETTE];
  const out: string[] = [
    '/* Gerado por client/src/theme/palettes.ts (npm run palettes:css). Não edite à mão (AD-144). */',
    `:root {\n${decls(base.colors)}\n  color-scheme: ${base.scheme};\n}`,
    `:root[data-states='cvd']${SCOPE} {\n${decls(states(base.cvdStates))}\n}`,
    `@media (prefers-contrast: more) {\n  :root:not([data-palette])${SCOPE} {\n${decls(hc.colors).replace(/^/gm, '  ')}\n    color-scheme: ${hc.scheme};\n  }\n  :root:not([data-palette])[data-states='cvd']${SCOPE} {\n${decls(states(hc.cvdStates)).replace(/^/gm, '  ')}\n  }\n}`,
  ];
  for (const id of PALETTE_IDS) {
    if (id === DEFAULT_PALETTE) continue;
    const p = PALETTES[id];
    out.push(`:root[data-palette='${id}']${SCOPE} {\n${decls(p.colors)}\n  color-scheme: ${p.scheme};\n}`);
    out.push(`:root[data-palette='${id}'][data-states='cvd']${SCOPE} {\n${decls(states(p.cvdStates))}\n}`);
  }
  out.push(`@media (forced-colors: active) {\n  :root${SCOPE} {\n${decls(FORCED, true).replace(/^/gm, '  ')}\n  }\n}`);
  return `${out.join('\n')}\n`;
}
