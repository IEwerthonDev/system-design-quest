// Generated from docs/design/mockups/runes.svg (docs/design/tools/runes.py). Original geometry, no third-party marks.
import type { ComponentCategory, ComponentType } from '@sdq/shared';

const GLYPHS: Readonly<Record<string, string>> = {
  'ui-check': "<path d=\"M5 12.5l4.5 4.5L19 7.5\"/>",
  'ui-close': "<path d=\"M6 6l12 12M18 6L6 18\"/>",
  'ui-chevron-left': "<path d=\"M15 5l-7 7 7 7\"/>",
  'ui-chevron-right': "<path d=\"M9 5l7 7-7 7\"/>",
  'ui-circle': "<circle cx=\"12\" cy=\"12\" r=\"6\"/>",
  'rune-client_web': "<g opacity=\".55\"><circle cx=\"12\" cy=\"12\" r=\"10\"/></g><rect x=\"7.5\" y=\"8.5\" width=\"9\" height=\"7\" rx=\"1\"/><path d=\"M7.5 10.8h9\"/>",
  'rune-client_mobile': "<g opacity=\".55\"><circle cx=\"12\" cy=\"12\" r=\"10\"/></g><rect x=\"9.3\" y=\"6.8\" width=\"5.4\" height=\"10.4\" rx=\"1.2\"/><path d=\"M11.3 15.2h1.4\"/>",
  'rune-dns': "<g opacity=\".55\"><path d=\"M12 1.8 20.8 6.9v10.2L12 22.2 3.2 17.1V6.9Z\"/></g><path d=\"M12 7v10M12 8.2h3.6l1.4 1.4-1.4 1.4H12M12 12.4H8.4L7 13.8l1.4 1.4H12\"/>",
  'rune-cdn': "<g opacity=\".55\"><path d=\"M12 1.8 20.8 6.9v10.2L12 22.2 3.2 17.1V6.9Z\"/></g><circle cx=\"12\" cy=\"12\" r=\"4.2\"/><path d=\"M7.8 12h8.4M12 7.8c-2.4 2.6-2.4 5.8 0 8.4 2.4-2.6 2.4-5.8 0-8.4\"/>",
  'rune-load_balancer': "<g opacity=\".55\"><path d=\"M12 1.5 22.5 12 12 22.5 1.5 12Z\"/></g><path d=\"M12 6.8v4.4M12 11.2 8.2 16M12 11.2V16.6M12 11.2 15.8 16\"/>",
  'rune-api_gateway': "<g opacity=\".55\"><path d=\"M12 1.5 22.5 12 12 22.5 1.5 12Z\"/></g><path d=\"M8.8 16V11.6a3.2 3.2 0 0 1 6.4 0V16M7.6 16h8.8\"/>",
  'rune-rate_limiter': "<g opacity=\".55\"><path d=\"M12 1.5 22.5 12 12 22.5 1.5 12Z\"/></g><path d=\"M9 7.6h6M9 16.4h6M9.8 7.6l4.4 8.8M14.2 7.6l-4.4 8.8\"/>",
  'rune-reverse_proxy': "<g opacity=\".55\"><path d=\"M12 1.5 22.5 12 12 22.5 1.5 12Z\"/></g><path d=\"M7.6 10.4h8l-1.8-1.8M16.4 13.6h-8l1.8 1.8\"/>",
  'rune-websocket_gateway': "<g opacity=\".55\"><path d=\"M12 1.5 22.5 12 12 22.5 1.5 12Z\"/></g><path d=\"M6.8 13.2 9.4 10.4l2.6 3.2 2.6-3.2 2.6 2.8\"/>",
  'rune-app_server': "<g opacity=\".55\"><path d=\"M6 2.5h12L21.5 6v12L18 21.5H6L2.5 18V6Z\"/></g><circle cx=\"12\" cy=\"12\" r=\"2.8\"/><path d=\"M12 6.4v2.2M12 15.4v2.2M6.4 12h2.2M15.4 12h2.2\"/>",
  'rune-microservice': "<g opacity=\".55\"><path d=\"M6 2.5h12L21.5 6v12L18 21.5H6L2.5 18V6Z\"/></g><rect x=\"7.2\" y=\"7.2\" width=\"4.2\" height=\"4.2\"/><rect x=\"12.6\" y=\"7.2\" width=\"4.2\" height=\"4.2\"/><rect x=\"9.9\" y=\"12.6\" width=\"4.2\" height=\"4.2\"/>",
  'rune-serverless': "<g opacity=\".55\"><path d=\"M6 2.5h12L21.5 6v12L18 21.5H6L2.5 18V6Z\"/></g><path d=\"M13 6.4 9 12.4h3l-1 5.2 4-6h-3Z\"/>",
  'rune-worker': "<g opacity=\".55\"><path d=\"M6 2.5h12L21.5 6v12L18 21.5H6L2.5 18V6Z\"/></g><path d=\"M7.6 8.2h7.4v3H7.6ZM11.3 11.2v6.4\"/>",
  'rune-auth_service': "<g opacity=\".55\"><path d=\"M12 2 20.5 5v6c0 5.5-3.7 9-8.5 11-4.8-2-8.5-5.5-8.5-11V5Z\"/></g><circle cx=\"9.4\" cy=\"11.6\" r=\"2.3\"/><path d=\"M11.7 11.6H17M15.2 11.6v2M16.9 11.6v1.5\"/>",
  'rune-waf': "<g opacity=\".55\"><path d=\"M12 2 20.5 5v6c0 5.5-3.7 9-8.5 11-4.8-2-8.5-5.5-8.5-11V5Z\"/></g><path d=\"M7.2 15.6V9.4h1.9v1.8H11V9.4h2v1.8h1.9V9.4h1.9v6.2Z\"/>",
  'rune-cache_redis': "<g opacity=\".55\"><path d=\"M7 2.8h10l5 6.2-10 13-10-13Z\"/><path d=\"M2 9h20\" opacity=\".45\"/></g><path d=\"M12 5.4 13.2 9 16.6 10.2 13.2 11.4 12 15 10.8 11.4 7.4 10.2 10.8 9Z\"/>",
  'rune-sql_db': "<g opacity=\".55\"><path d=\"M7 2.8h10l5 6.2-10 13-10-13Z\"/><path d=\"M2 9h20\" opacity=\".45\"/></g><ellipse cx=\"12\" cy=\"7.6\" rx=\"3.6\" ry=\"1.3\"/><path d=\"M8.4 7.6v5c0 .8 1.6 1.4 3.6 1.4s3.6-.6 3.6-1.4v-5M8.4 10.1c0 .8 1.6 1.4 3.6 1.4s3.6-.6 3.6-1.4\"/>",
  'rune-nosql_db': "<g opacity=\".55\"><path d=\"M7 2.8h10l5 6.2-10 13-10-13Z\"/><path d=\"M2 9h20\" opacity=\".45\"/></g><circle cx=\"9.8\" cy=\"8\" r=\"1.1\"/><circle cx=\"14.2\" cy=\"8\" r=\"1.1\"/><circle cx=\"9.8\" cy=\"12\" r=\"1.1\"/><circle cx=\"14.2\" cy=\"12\" r=\"1.1\"/>",
  'rune-object_storage': "<g opacity=\".55\"><path d=\"M7 2.8h10l5 6.2-10 13-10-13Z\"/><path d=\"M2 9h20\" opacity=\".45\"/></g><path d=\"M8 9.6h8v4.6H8ZM8 9.6q4-3.4 8 0M12 11.2v1.4\"/>",
  'rune-search_engine': "<g opacity=\".55\"><path d=\"M7 2.8h10l5 6.2-10 13-10-13Z\"/><path d=\"M2 9h20\" opacity=\".45\"/></g><circle cx=\"11.2\" cy=\"9.4\" r=\"2.6\"/><path d=\"m13.1 11.3 2.5 2.5\"/>",
  'rune-message_queue': "<g opacity=\".55\"><path d=\"M4 21.5V10Q4 3 12 2q8 1 8 8v11.5Z\"/></g><path d=\"m7.4 10.4 2.2 2.8-2.2 2.8M11 10.4l2.2 2.8-2.2 2.8M14.6 10.4l2.2 2.8-2.2 2.8\"/>",
  'rune-kafka': "<g opacity=\".55\"><path d=\"M4 21.5V10Q4 3 12 2q8 1 8 8v11.5Z\"/></g><path d=\"M8.2 9v9M10.7 9v9M13.2 9v9M15.7 9v9\" /><path d=\"M7.4 9h9\" opacity=\".6\"/>",
  'rune-pub_sub': "<g opacity=\".55\"><path d=\"M4 21.5V10Q4 3 12 2q8 1 8 8v11.5Z\"/></g><circle cx=\"12\" cy=\"15.4\" r=\"1.2\"/><path d=\"M9.4 12.8a3.6 3.6 0 0 1 5.2 0M7.6 10.8a6.2 6.2 0 0 1 8.8 0\"/>",
  'rune-notification': "<g opacity=\".55\"><path d=\"M4 21.5V10Q4 3 12 2q8 1 8 8v11.5Z\"/></g><path d=\"M9.2 16v-3.4a2.8 2.8 0 0 1 5.6 0V16ZM8.2 16h7.6M11.3 18h1.4\"/>",
  'rune-monitoring': "<g opacity=\".55\"><path d=\"M1.5 12Q12 1 22.5 12 12 23 1.5 12Z\"/></g><path d=\"M5.4 12h2.8l1.4-2.8 2 5.6 2-5.6 1.4 2.8h3.6\"/>",
  'rune-logging': "<g opacity=\".55\"><path d=\"M1.5 12Q12 1 22.5 12 12 23 1.5 12Z\"/></g><path d=\"M8.4 10.2h7.2M8.4 12h7.2M8.4 13.8h4.6\"/>",
  'school-client': "<circle cx=\"12\" cy=\"12\" r=\"10\"/><circle cx=\"12\" cy=\"12\" r=\"1.4\" fill=\"currentColor\" stroke=\"none\"/>",
  'school-edge': "<path d=\"M12 1.8 20.8 6.9v10.2L12 22.2 3.2 17.1V6.9Z\"/><circle cx=\"12\" cy=\"12\" r=\"1.4\" fill=\"currentColor\" stroke=\"none\"/>",
  'school-traffic': "<path d=\"M12 1.5 22.5 12 12 22.5 1.5 12Z\"/><circle cx=\"12\" cy=\"12\" r=\"1.4\" fill=\"currentColor\" stroke=\"none\"/>",
  'school-compute': "<path d=\"M6 2.5h12L21.5 6v12L18 21.5H6L2.5 18V6Z\"/><circle cx=\"12\" cy=\"12\" r=\"1.4\" fill=\"currentColor\" stroke=\"none\"/>",
  'school-data': "<path d=\"M7 2.8h10l5 6.2-10 13-10-13Z\"/><path d=\"M2 9h20\" opacity=\".45\"/><circle cx=\"12\" cy=\"12\" r=\"1.4\" fill=\"currentColor\" stroke=\"none\"/>",
  'school-messaging': "<path d=\"M4 21.5V10Q4 3 12 2q8 1 8 8v11.5Z\"/><circle cx=\"12\" cy=\"12\" r=\"1.4\" fill=\"currentColor\" stroke=\"none\"/>",
  'school-observability': "<path d=\"M1.5 12Q12 1 22.5 12 12 23 1.5 12Z\"/><circle cx=\"12\" cy=\"12\" r=\"1.4\" fill=\"currentColor\" stroke=\"none\"/>",
  'school-security': "<path d=\"M12 2 20.5 5v6c0 5.5-3.7 9-8.5 11-4.8-2-8.5-5.5-8.5-11V5Z\"/><circle cx=\"12\" cy=\"12\" r=\"1.4\" fill=\"currentColor\" stroke=\"none\"/>",
  'ui-back': "<path d=\"M15 5 8 12l7 7\"/>",
  'ui-play': "<path d=\"M8 5.5v13l10-6.5Z\"/>",
  'ui-stop': "<rect x=\"7\" y=\"7\" width=\"10\" height=\"10\" rx=\"1\"/>",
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
  'ui-spiral': "<path d=\"M12 12a1 1 0 0 1 1 1 2 2 0 0 1-2 2 3 3 0 0 1-3-3 5 5 0 0 1 5-5 8 8 0 0 1 8 8\"/>",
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
};
const SVG_NS = 'http://www.w3.org/2000/svg';

export type UiGlyph =
  | 'check'
  | 'close'
  | 'chevron-left'
  | 'chevron-right'
  | 'circle'
  | 'back'
  | 'play'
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
  | 'spiral';

export function hasGlyph(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(GLYPHS, id);
}

function buildGlyph(id: string, className: string, label?: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.6');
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

/** Rune glyph for a component type (stone outline = category, inner mark = component). */
export function runeIcon(type: ComponentType | string, className = 'sdq-rune'): SVGSVGElement {
  const id = `rune-${type}`;
  return buildGlyph(hasGlyph(id) ? id : 'rune-app_server', className);
}

/** School (category) glyph used in palette headings. */
export function schoolIcon(category: ComponentCategory, className = 'sdq-rune'): SVGSVGElement {
  return buildGlyph(`school-${category}`, className);
}

export function uiIcon(name: UiGlyph, className = 'sdq-icon', label?: string): SVGSVGElement {
  return buildGlyph(`ui-${name}`, className, label);
}
