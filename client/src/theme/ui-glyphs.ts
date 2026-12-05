const SVG_NS = 'http://www.w3.org/2000/svg';

/** Interface glyphs of the canvas chrome (not runes): same 24px stroke grid as `uiIcon`. */
const CHROME_GLYPHS = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  map: '<rect x="3.5" y="5" width="17" height="14" rx="1"/><rect x="11" y="11" width="7" height="5.5" rx="0.5"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="1"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  unlock: '<rect x="5" y="10.5" width="14" height="9.5" rx="1"/><path d="M8 10.5V7.5a4 4 0 0 1 7.6-1.7"/>',
  frame: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  scroll: '<path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 0 2 2H8a2 2 0 0 1-2-2Z"/><path d="M9 9h7M9 12h7M9 15h4"/>',
  versions: '<rect x="3.5" y="6" width="11" height="13" rx="1"/><path d="M8 3.5h11.5a1 1 0 0 1 1 1V16"/>',
  draw: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.3 11 15.7 7M8.3 13l7.4 4"/>',
  diagram: '<rect x="3.5" y="3.5" width="7" height="5" rx="0.5"/><rect x="13.5" y="15.5" width="7" height="5" rx="0.5"/><path d="M7 8.5V18h6.5"/>',
  disaster: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5.3 1.5 1 2.5 2 3 0-3 0-5.5 1-8.5Z"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="1"/><path d="M6 10h1M10 10h1M14 10h1M18 10h0M7 14h10"/>',
  command: '<path d="M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3Z"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="1"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
} as const;

export type ChromeGlyph = keyof typeof CHROME_GLYPHS;

export function chromeIcon(name: ChromeGlyph, className = 'sdq-icon'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.6');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  svg.dataset.glyph = `chrome-${name}`;
  svg.innerHTML = CHROME_GLYPHS[name];
  return svg;
}
