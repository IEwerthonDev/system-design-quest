// Bênção glyphs from docs/design/mockups/roguelike/bencao.html (same 24px stroke grid as uiIcon). Original geometry.
import type { BoonId, CurseFamily } from '@sdq/shared';
import { schoolIcon, uiIcon } from '../theme/runes';


const BOON_GLYPHS: Readonly<Record<string, string>> = {
  'boon-coffee': '<path d="M5 10h11v4a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5Z"/><path d="M16 11.2h1.4a2.4 2.4 0 0 1 0 4.8H16"/><path d="M8.6 7.4c0-1.1 1-1.5 1-2.6M12.2 7.4c0-1.1 1-1.5 1-2.6"/>',
  'boon-pre_scale': '<path d="M4 20h16"/><path d="M6 20v-5h3v5M10.5 20v-8h3v8M15 20V9h3v11"/><path d="M5 9.5 10 5l2.5 2.5L16 4M13.4 4H16v2.6"/>',
  'boon-autoscaling': '<rect x="8.5" y="8.5" width="7" height="7" rx="1"/><path d="M3.5 8V3.5H8M20.5 16v4.5H16M3.5 3.5l4 4M20.5 20.5l-4-4M16 3.5h4.5V8M8 20.5H3.5V16M20.5 3.5l-4 4M3.5 20.5l4-4"/>',
  'boon-backpressure': '<path d="M3 12h9.5M9.5 8.5 13 12l-3.5 3.5"/><path d="M16.5 5v14M20 8v8"/>',
  'boon-right_index': '<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/>',
  'boon-warm_cache': '<path d="M12 2.8 21.2 12 12 21.2 2.8 12Z" opacity=".55"/><path d="M12 16.4c-1.9 0-3-1.2-3-2.8 0-1.9 1.9-2.8 1.9-4.7 1.5 1 1.7 2.1 1.5 2.9.8-.2 1.3-1 1.3-1.7.9 1 1.3 2.1 1.3 3.5 0 1.6-1.1 2.8-3 2.8Z"/>',
  'boon-feature_flag': '<path d="M6.5 21V3.5"/><path d="M6.5 4.5h11l-2.6 3.8 2.6 3.8h-11"/>',
  'boon-canary': '<path d="M3.5 15.5c3 0 4.2-3.2 7.2-3.2 2.1 0 3.3-1.9 3.3-4a3.1 3.1 0 0 1 6.1-.7L18 8.6v2c0 4.3-3.2 7.4-8 7.4H6Z"/><circle cx="16.8" cy="7.6" r=".7" fill="currentColor" stroke="none"/><path d="m9.5 18-1 3M12.5 18v3"/>',
  'boon-circuit_breaker_boon': '<path d="M2.5 14h5M16.5 14h5"/><circle cx="8.8" cy="14" r="1.4"/><circle cx="15.2" cy="14" r="1.4"/><path d="m9.9 13.1 5.6-6.4"/>',
  'boon-rollback': '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 3.8v4.4h4.4"/><path d="M12 8v4.3l2.8 1.8"/>',
  'boon-runbook': '<path d="M5.5 4h11a2 2 0 0 1 2 2v14h-11a2 2 0 0 1-2-2Z"/><path d="M5.5 18a2 2 0 0 1 2-2h11"/><path d="m8.4 8.6 1.3 1.3 2.4-2.4M8.4 12.6l1.3 1.3 2.4-2.4"/>',
  'boon-postmortem': '<path d="M6 3h8.5L19 7.5V21H6Z"/><path d="M14.5 3v4.5H19"/><path d="M9 11.5h7M9 14.5h7M9 17.5h4"/>',
  'boon-pair_programming': '<circle cx="8" cy="8.5" r="2.7"/><circle cx="16" cy="8.5" r="2.7"/><path d="M3.3 19.5a4.7 4.7 0 0 1 9.4 0M11.3 19.5a4.7 4.7 0 0 1 9.4 0"/>',
  'boon-staff_oncall': '<path d="M12 3.2 14.6 8.6l5.9.8-4.3 4.1 1 5.8L12 16.6l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8Z"/>',
  'boon-calm_oncall': '<rect x="4.5" y="6" width="15" height="12" rx="2"/><path d="M14 9a3.2 3.2 0 1 0 0 6 3.8 3.8 0 0 1 0-6Z"/>',
  'boon-friday_freeze': '<rect x="4" y="5.5" width="16" height="14.5" rx="1"/><path d="M4 9.5h16M8.5 3.5v4M15.5 3.5v4"/><path d="m9.7 12.5 4.6 4.6M14.3 12.5l-4.6 4.6"/>',
  'boon-rubber_duck': '<path d="M4.5 14.2c0 3 3.1 5.3 7.5 5.3s7.5-2.3 7.5-5.3c0-1.6-1.1-2.7-2.7-2.7h-2.4a3.6 3.6 0 1 0-5.8-2.8c0 1.1.4 2.1 1.1 2.8H7.2c-1.6 0-2.7 1.1-2.7 2.7Z"/><path d="m14.5 7.5 2.6-.6"/><circle cx="11.2" cy="8.3" r=".7" fill="currentColor" stroke="none"/>',
  'boon-load_test': '<path d="M3.5 17a8.5 8.5 0 1 1 17 0"/><path d="M3.5 17h17"/><path d="m12 17 4.3-5.2"/><path d="M6.5 13.2l1.2.7M12 8.5v1.4M17.5 13.2l-1.2.7"/>',
  'boon-accepted_answer': '<path d="M4 4.5h16v10.5h-9.5L6 19.5V15H4Z"/><path d="m8.6 9.9 2.2 2.2 4.6-4.6"/>',
  'boon-dark_mode': '<path d="M19.5 14.6A7.8 7.8 0 1 1 9.4 4.5a6.2 6.2 0 0 0 10.1 10.1Z"/>',
  'boon-cloud_credits': '<path d="M7 18.5h10a4 4 0 0 0 .6-8 5.6 5.6 0 0 0-10.9-.8A4.4 4.4 0 0 0 7 18.5Z"/><path d="M12 11.3v4.6M9.7 13.6h4.6"/>',
  'ui-boon': '<circle cx="12" cy="12" r="2.4"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.6 2.6M15.8 15.8l2.6 2.6M5.6 18.4l2.6-2.6M15.8 8.2l2.6-2.6"/>',
};
const EXTRA: Readonly<Record<string, string>> = {
  'rarity-common': '<circle cx="12" cy="12" r="5"/>',
  'rarity-magic': '<path d="M12 5.5 18.5 12 12 18.5 5.5 12Z"/>',
  'rarity-rare': '<path d="M8 6h8l3.5 4.2L12 19 4.5 10.2Z"/><path d="M4.5 10.2h15" opacity=".6"/>',
  'rarity-unique': '<path d="M4 17 3 7l5 4 4-6 4 6 5-4-1 10Z"/><path d="M4 20h16"/>',
  'wave-strike': '<path d="M13 2 5 13h6l-1 9 8-11h-6Z"/>',
};

const SVG_NS = 'http://www.w3.org/2000/svg';

function glyph(id: string, className: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.6');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  svg.dataset.glyph = id;
  svg.innerHTML = BOON_GLYPHS[id] ?? EXTRA[id] ?? '';
  return svg;
}

export type RarityKey = 'common' | 'magic' | 'rare' | 'unique' | 'legendary';

export function boonIcon(id: BoonId, className = 'sdq-icon'): SVGSVGElement {
  return glyph(BOON_GLYPHS[`boon-${id}`] ? `boon-${id}` : 'ui-boon', className);
}

/** Generic Bênção mark (HUD group, Códex section). */
export function boonMark(className = 'sdq-icon'): SVGSVGElement {
  return glyph('ui-boon', className);
}

/** Rarity shape: the word goes next to it, never the colour alone (RG-12.3). */
export function rarityIcon(rarity: RarityKey, className = 'sdq-icon'): SVGSVGElement {
  return glyph(`rarity-${rarity === 'legendary' ? 'unique' : rarity}`, className);
}

export function strikeIcon(className = 'sdq-icon'): SVGSVGElement {
  return glyph('wave-strike', className);
}

const FAMILY_SCHOOL: Record<CurseFamily, Parameters<typeof schoolIcon>[0] | null> = {
  compute: 'compute',
  data: 'data',
  cache_edge: 'edge',
  network: 'traffic',
  messaging: 'messaging',
  business: null,
};

export function curseIcon(family: CurseFamily, className = 'sdq-icon'): SVGSVGElement {
  const school = FAMILY_SCHOOL[family];
  return school ? schoolIcon(school, className) : uiIcon('scales', className);
}
