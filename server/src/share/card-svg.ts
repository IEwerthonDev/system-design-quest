import { BRAND_SPIRAL, RUNES_V2 } from '@sdq/shared';
import { CARD_COLORS, type CardGlyph, type CardSeal, type CardText, type ShareCardLayout } from './card-layout';
import type { FontRole } from './glyph-widths';

/** Nomes de família das fontes embutidas (server/assets/fonts), iguais aos do CSS do jogo. */
export const CARD_FONT_FAMILY: Record<FontRole, string> = {
  display: 'Grenze Gotisch',
  body: 'Alegreya Sans Medium',
  mono: 'JetBrains Mono',
};

export function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

const r = (n: number): string => (Math.round(n * 10) / 10).toString();

function textEl(t: CardText): string {
  const anchor = t.anchor === 'start' ? '' : ` text-anchor="${t.anchor}"`;
  return `<text x="${r(t.x)}" y="${r(t.y)}" font-family="${CARD_FONT_FAMILY[t.font]}" font-size="${t.size}" fill="${t.fill}"${anchor}>${escapeXml(t.text)}</text>`;
}

/**
 * A runa v2 (grade 24, `currentColor`) pronta para o resvg, que não lê `var()`: o nó de destaque (`--rune-node`)
 * vira ametista clara e o resto, a cor da raridade.
 */
export function runeMarkup(id: string, color: string): string {
  const raw = RUNES_V2[id] ?? '';
  return raw
    .replace(/fill="currentColor" stroke="none" style="fill:var\(--rune-node,currentColor\)"/g, `fill="${CARD_COLORS.arcaneHi}" stroke="none"`)
    .replace(/currentColor/g, color);
}

function hexPoints(cx: number, cy: number, radius: number): string {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return `${r(cx + radius * Math.cos(a))},${r(cy + radius * Math.sin(a))}`;
  }).join(' ');
}

/** Ícone do veredito numa caixa quadrada: visto, exclamação, xis. */
function toneIcon(tone: CardSeal['tone'], x: number, y: number, size: number, color: string): string {
  const s = size / 24;
  const g = (body: string) =>
    `<g transform="translate(${r(x)} ${r(y)}) scale(${Math.round(s * 100) / 100})" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${body}</g>`;
  if (tone === 'pass') return g('<circle cx="12" cy="12" r="10"/><path d="m7 12.5 3.5 3.5L17 9"/>');
  if (tone === 'fail') return g('<circle cx="12" cy="12" r="10"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7"/>');
  return g(`<circle cx="12" cy="12" r="10"/><path d="M12 7v6"/><circle cx="12" cy="16.6" r="0.6" fill="${color}"/>`);
}

function sealEl(seal: CardSeal): string {
  const out: string[] = [];
  out.push(`<polygon points="${hexPoints(seal.cx, seal.cy, seal.r)}" fill="${CARD_COLORS.crypt}" stroke="${seal.color}" stroke-width="4" stroke-linejoin="round"/>`);
  out.push(`<polygon points="${hexPoints(seal.cx, seal.cy, seal.r - 10)}" fill="none" stroke="${CARD_COLORS.lineGold}" stroke-width="1.5"/>`);
  if (seal.sealed) {
    for (let i = 0; i < 6; i += 1) {
      const a = (Math.PI / 3) * i - Math.PI / 2;
      const x = seal.cx + seal.r * Math.cos(a);
      const y = seal.cy + seal.r * Math.sin(a);
      out.push(`<rect x="${r(x - 5)}" y="${r(y - 5)}" width="10" height="10" transform="rotate(45 ${r(x)} ${r(y)})" fill="${CARD_COLORS.rarity.unique}"/>`);
    }
  }
  if (seal.iconInside) out.push(toneIcon(seal.tone, seal.cx - seal.r * 0.43, seal.cy - seal.r * 0.43, seal.r * 0.86, seal.color));
  if (seal.icon) out.push(toneIcon(seal.tone, seal.icon.x, seal.icon.y, seal.icon.size, seal.color));
  return out.join('');
}

function glyphEl(g: CardGlyph): string {
  const box = g.r * 1.3;
  const s = box / 24;
  const parts = [
    `<circle cx="${r(g.cx)}" cy="${r(g.cy)}" r="${r(g.r)}" fill="${CARD_COLORS.crypt}" stroke="${g.stroke}" stroke-width="2.5"/>`,
    `<g transform="translate(${r(g.cx - box / 2)} ${r(g.cy - box / 2)}) scale(${Math.round(s * 1000) / 1000})" fill="none" stroke="${g.stroke}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${runeMarkup(g.rune, g.stroke)}</g>`,
  ];
  if (g.hot) parts.push(`<circle cx="${r(g.cx)}" cy="${r(g.cy)}" r="${r(g.r + 7)}" fill="none" stroke="${CARD_COLORS.hot}" stroke-width="3.5"/>`);
  return parts.join('');
}

/**
 * SVG da prévia (AD-143): fundo abismo com um halo ametista e o céu de estrelas atrás da constelação, curvas com
 * gradiente, glifos com a runa, um único brilho (blur + merge) só na caixa da constelação, selo e textos.
 */
export function renderCardSvg(layout: ShareCardLayout, options: { textOnly?: boolean } = {}): string {
  const { width, height } = layout;
  const parts: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`];
  if (!options.textOnly) {
    const a = layout.constellation;
    const cx = a.x + a.w / 2;
    const cy = a.y + a.h / 2;
    const defs: string[] = [
      `<radialGradient id="halo" gradientUnits="userSpaceOnUse" cx="${r(cx)}" cy="${r(cy)}" r="300"><stop offset="0" stop-color="${CARD_COLORS.arcaneNight}" stop-opacity="0.85"/><stop offset="1" stop-color="${CARD_COLORS.abyss}" stop-opacity="0"/></radialGradient>`,
      `<filter id="glow" filterUnits="userSpaceOnUse" x="${r(a.x - 24)}" y="${r(a.y - 24)}" width="${r(a.w + 48)}" height="${r(a.h + 48)}"><feGaussianBlur in="SourceGraphic" stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`,
    ];
    layout.links.forEach((l, i) => {
      defs.push(
        `<linearGradient id="l${i}" gradientUnits="userSpaceOnUse" x1="${r(l.x1)}" y1="${r(l.y1)}" x2="${r(l.x2)}" y2="${r(l.y2)}"><stop offset="0" stop-color="${CARD_COLORS.arcane}"/><stop offset="1" stop-color="${l.to}"/></linearGradient>`,
      );
    });
    parts.push(`<defs>${defs.join('')}</defs>`);
    parts.push(`<rect width="${width}" height="${height}" fill="${CARD_COLORS.abyss}"/>`);
    parts.push(`<rect x="${r(cx - 300)}" y="${r(cy - 300)}" width="600" height="600" fill="url(#halo)"/>`);
    for (const s of layout.stars) parts.push(`<circle cx="${s.x}" cy="${s.y}" r="${s.r}" fill="${CARD_COLORS.arcaneHi}" fill-opacity="${s.opacity}"/>`);
    parts.push(`<rect x="16" y="16" width="${width - 32}" height="${height - 32}" rx="16" fill="none" stroke="${CARD_COLORS.lineGold}" stroke-width="2"/>`);
    const glow: string[] = [];
    layout.links.forEach((l, i) => glow.push(`<path d="${l.d}" fill="none" stroke="url(#l${i})" stroke-width="3" stroke-linecap="round" stroke-opacity="0.9"/>`));
    for (const g of layout.glyphs) glow.push(glyphEl(g));
    parts.push(`<g filter="url(#glow)">${glow.join('')}</g>`);
    if (layout.seal) parts.push(sealEl(layout.seal));
    const b = layout.brand;
    parts.push(
      `<g transform="translate(${r(b.x)} ${r(b.y)}) scale(${Math.round((b.size / 24) * 100) / 100})" fill="none" stroke="${CARD_COLORS.rarity.unique}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${BRAND_SPIRAL}</g>`,
    );
  }
  for (const t of layout.texts) if (t.text) parts.push(textEl(t));
  parts.push('</svg>');
  return parts.join('');
}
