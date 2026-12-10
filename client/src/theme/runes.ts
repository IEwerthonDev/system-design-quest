// UI glyphs from docs/design/tools/runes.py; component and school runes from runas v2 (@sdq/shared runes/runes-v2). Original geometry, no third-party marks.
import type { ComponentCategory, ComponentType } from '@sdq/shared';
// Caminho relativo (como runes/blurbs.ts): este módulo também roda dentro do vite.config, onde o alias não existe.
import { BRAND_SPIRAL, RUNES_V2 } from '../../../libs/shared/src/runes/runes-v2';

const GLYPHS: Readonly<Record<string, string>> = {
  'ui-close': "<path d=\"M6 6l12 12M18 6L6 18\"/>",
  'ui-chevron-left': "<path d=\"M15 5l-7 7 7 7\"/>",
  'ui-chevron-right': "<path d=\"M9 5l7 7-7 7\"/>",
  'ui-circle': "<circle cx=\"12\" cy=\"12\" r=\"6\"/>",
  'ui-back': "<path d=\"M15 5 8 12l7 7\"/>",
  'ui-play': "<path d=\"M8 5.5v13l10-6.5Z\"/>",
  'ui-stop': "<rect x=\"7\" y=\"7\" width=\"10\" height=\"10\" rx=\"1\"/>",
  'ui-fast': "<path d=\"M4 6.5v11l7.5-5.5Z\"/><path d=\"M12.5 6.5v11l7.5-5.5Z\"/>",
  'ui-pause': "<path d=\"M8.5 6v12M15.5 6v12\"/>",
  'ui-undo': "<path d=\"M9 7 5 11l4 4\"/><path d=\"M5 11h9a5 5 0 0 1 0 10h-3\"/>",
  'ui-redo': "<path d=\"m15 7 4 4-4 4\"/><path d=\"M19 11h-9a5 5 0 0 0 0 10h3\"/>",
  'ui-more': "<circle cx=\"6\" cy=\"12\" r=\"1.2\"/><circle cx=\"12\" cy=\"12\" r=\"1.2\"/><circle cx=\"18\" cy=\"12\" r=\"1.2\"/>",
  'ui-coin': "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><circle cx=\"12\" cy=\"12\" r=\"5.5\" opacity=\".6\"/><path d=\"M12 9v6\"/>",
  'ui-hourglass': "<path d=\"M7 3.5h10M7 20.5h10M8 3.5c0 5 8 5 8 8.5s-8 3.5-8 8.5M16 3.5c0 5-8 5-8 8.5s8 3.5 8 8.5\"/>",
  'ui-skull': "<path d=\"M5 11a7 7 0 0 1 14 0v3l-2 1v3H7v-3l-2-1Z\"/><circle cx=\"9.3\" cy=\"11.5\" r=\"1.6\"/><circle cx=\"14.7\" cy=\"11.5\" r=\"1.6\"/><path d=\"M11 18v-2M13 18v-2\"/>",
  'ui-chain-broken': "<path d=\"M9.5 14.5 7 17a3 3 0 0 1-4-4l2.5-2.5M14.5 9.5 17 7a3 3 0 0 1 4 4l-2.5 2.5M8 4v2M4 8h2M16 20v-2M20 16h-2\"/>",
  'ui-eye': "<path d=\"M2 12q10-11 20 0-10 11-20 0Z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
  'ui-flame': "<path d=\"M12 21c-4 0-6-2.6-6-6 0-4 4-6 4-10 3 2 3.5 4.5 3 6 1.5-.5 2.5-2 2.5-3.5C18 9.5 18 12 18 15c0 3.4-2 6-6 6Z\"/>",
  'ui-sage': "<path d=\"M12 3 4 7l8 4 8-4Z\"/><path d=\"M7 9v5c0 1.5 2.2 3 5 3s5-1.5 5-3V9M20 7v6\"/>",
  'ui-scales': "<path d=\"M12 4v16M7 20h10M5 7h14M5 7l-2.5 6a2.5 2.5 0 0 0 5 0ZM19 7l-2.5 6a2.5 2.5 0 0 0 5 0Z\"/>",
  'ui-seal': "<path d=\"M12 2.5l2.2 1.6 2.7-.2.9 2.6 2.3 1.4-.6 2.6 1 2.5-2 1.8-.3 2.7-2.6.6-1.6 2.2-2.5-1-2.5 1-1.6-2.2-2.6-.6-.3-2.7-2-1.8 1-2.5-.6-2.6 2.3-1.4.9-2.6 2.7.2Z\"/><path d=\"m8.6 12.2 2.3 2.3 4.6-4.8\"/>",
  'ui-spiral': BRAND_SPIRAL,
  'ui-versions': "<rect x=\"3.5\" y=\"6\" width=\"11\" height=\"13\" rx=\"1\"/><path d=\"M8 3.5h11.5a1 1 0 0 1 1 1V16\"/>",
  'ui-compare': "<path d=\"M12 3v18M4 7h5v10H4ZM15 5h5v14h-5Z\"/>",
  'ui-scroll': "<path d=\"M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 0 2 2H8a2 2 0 0 1-2-2Z\"/><path d=\"M9 9h7M9 12h7M9 15h4\"/>",
  'ui-bolt': "<path d=\"M13 2 5 13h6l-1 9 8-11h-6Z\"/>",
  'ui-share': "<circle cx=\"6\" cy=\"12\" r=\"2.3\"/><circle cx=\"18\" cy=\"6\" r=\"2.3\"/><circle cx=\"18\" cy=\"18\" r=\"2.3\"/><path d=\"m8 11 8-4M8 13l8 4\"/>",
  'ui-gear': "<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1\"/>",
  'ui-grimoire': "<path d=\"M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3Z\"/><path d=\"M5 17a3 3 0 0 1 3-3h10\"/><path d=\"m11.5 6.5 1.2 2.3 2.3 1.2-2.3 1.2-1.2 2.3-1.2-2.3L8 10l2.3-1.2Z\"/>",
  'ui-crown': "<path d=\"M4 17 3 7l5 4 4-6 4 6 5-4-1 10Z\"/><path d=\"M4 20h16\"/>",
  'ui-check': "<path d=\"m5 12.5 4.5 4.5L19 7.5\"/>",
  'ui-x': "<path d=\"M6 6l12 12M18 6 6 18\"/>",
  ...RUNES_V2,
};
const RUNE_STROKE = '1.75';
const SVG_NS = 'http://www.w3.org/2000/svg';

export type UiGlyph =
  | 'crown'
  | 'grimoire'
  | 'gear'
  | 'share'
  | 'check'
  | 'close'
  | 'chevron-left'
  | 'chevron-right'
  | 'circle'
  | 'back'
  | 'play'
  | 'fast'
  | 'pause'
  | 'stop'
  | 'undo'
  | 'redo'
  | 'more'
  | 'coin'
  | 'hourglass'
  | 'skull'
  | 'chain-broken'
  | 'eye'
  | 'flame'
  | 'sage'
  | 'scales'
  | 'seal'
  | 'scroll'
  | 'spiral';

/** Same drawing as `uiIcon`/`runeIcon`, as an SVG string (prerendered pages, no DOM). */
export function glyphMarkup(id: string, className: string, stroke = id.startsWith('rune-') ? RUNE_STROKE : '1.6'): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" class="${className}" aria-hidden="true">${GLYPHS[id] ?? ''}</svg>`;
}

export function hasGlyph(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(GLYPHS, id);
}

function buildGlyph(id: string, className: string, label?: string, stroke = '1.6'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', stroke);
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('class', className);
  svg.dataset.glyph = id;
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }
  svg.innerHTML = GLYPHS[id] ?? '';
  return svg;
}

export interface RuneOptions {
  /** Rendered size in px; at 16 or less the lighter `-16` drawing is used when it exists. */
  size?: number;
}

function runeId(base: string, options: RuneOptions): string {
  if (options.size !== undefined && options.size <= 16 && hasGlyph(`${base}-16`)) return `${base}-16`;
  return base;
}

/** Runa v2 simples for a component type. */
export function runeIcon(
  type: ComponentType | string,
  className = 'sdq-rune',
  options: RuneOptions = {},
): SVGSVGElement {
  const base = hasGlyph(`rune-${type}`) ? `rune-${type}` : 'rune-app_server';
  return buildGlyph(runeId(base, options), className, undefined, RUNE_STROKE);
}

/** School (category) runa v2 used in palette headings. */
export function schoolIcon(
  category: ComponentCategory,
  className = 'sdq-rune',
  options: RuneOptions = {},
): SVGSVGElement {
  return buildGlyph(runeId(`school-${category}`, options), className, undefined, RUNE_STROKE);
}

export function uiIcon(name: UiGlyph, className = 'sdq-icon', label?: string): SVGSVGElement {
  return buildGlyph(`ui-${name}`, className, label);
}
