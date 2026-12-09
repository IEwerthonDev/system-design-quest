import { CARD_COLORS, type CardText, type ShareCardLayout } from './card-layout';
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
  const anchor = t.anchor === 'end' ? ' text-anchor="end"' : '';
  return `<text x="${r(t.x)}" y="${r(t.y)}" font-family="${CARD_FONT_FAMILY[t.font]}" font-size="${t.size}" fill="${t.fill}"${anchor}>${escapeXml(t.text)}</text>`;
}

/** SVG da prévia: moldura do grimório, conexões com pontos de fluxo, peças e textos. */
export function renderCardSvg(layout: ShareCardLayout, options: { textOnly?: boolean } = {}): string {
  const { width, height } = layout;
  const parts: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`];
  if (!options.textOnly) {
    parts.push(`<rect width="${width}" height="${height}" fill="${CARD_COLORS.abyss}"/>`);
    parts.push(`<rect x="20" y="20" width="${width - 40}" height="${height - 40}" rx="14" fill="${CARD_COLORS.crypt}" stroke="${CARD_COLORS.lineGold}" stroke-width="2"/>`);
    const d = layout.drawing;
    parts.push(`<rect x="${r(d.x - 12)}" y="${r(d.y - 8)}" width="${r(d.w + 24)}" height="${r(d.h + 16)}" rx="10" fill="${CARD_COLORS.abyss}" stroke="${CARD_COLORS.lineIron}" stroke-width="1.5"/>`);
    parts.push(`<line x1="64" y1="486" x2="${width - 64}" y2="486" stroke="${CARD_COLORS.lineIron}" stroke-width="1.5"/>`);
    /* traço e borda acompanham o tamanho da miniatura (a peça de 200 px do canvas tem borda de ~3 px) */
    const strokeW = Math.max(2, Math.min(7, (layout.nodes[0]?.w ?? 100) / 40));
    for (const e of layout.edges) {
      parts.push(`<line x1="${r(e.x1)}" y1="${r(e.y1)}" x2="${r(e.x2)}" y2="${r(e.y2)}" stroke="${CARD_COLORS.arcane}" stroke-opacity="0.75" stroke-width="${r(strokeW)}" stroke-linecap="round"/>`);
      for (const f of [0.35, 0.65]) {
        parts.push(`<circle cx="${r(e.x1 + (e.x2 - e.x1) * f)}" cy="${r(e.y1 + (e.y2 - e.y1) * f)}" r="${r(strokeW * 1.6)}" fill="${CARD_COLORS.bone}"/>`);
      }
    }
    for (const n of layout.nodes) {
      const radius = Math.min(12, n.w / 10);
      parts.push(`<rect x="${r(n.x)}" y="${r(n.y)}" width="${r(n.w)}" height="${r(n.h)}" rx="${r(radius)}" fill="${CARD_COLORS.stone}" stroke="${n.stroke}" stroke-width="${r(Math.max(1.5, Math.min(6, n.w / 45)))}"/>`);
    }
  }
  for (const t of layout.texts) if (t.text) parts.push(textEl(t));
  parts.push('</svg>');
  return parts.join('');
}
