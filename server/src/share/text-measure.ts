import { GLYPH_WIDTHS, type FontRole } from './glyph-widths';

const ELLIPSIS = '…';

const tables = Object.fromEntries(
  (Object.keys(GLYPH_WIDTHS) as FontRole[]).map((role) => {
    const { chars, widths } = GLYPH_WIDTHS[role];
    const map = new Map<string, number>();
    Array.from(chars).forEach((ch, i) => map.set(ch, widths[i]!));
    return [role, map];
  }),
) as Record<FontRole, Map<string, number>>;

/** Troca o que a fonte embutida não desenha (emoji, CJK, controle) por `?`: a imagem nunca mostra glifo vazio. */
export function sanitizeForFont(text: string, font: FontRole): string {
  const table = tables[font];
  return Array.from(text.replace(/\s+/g, ' '))
    .map((ch) => (table.has(ch) ? ch : '?'))
    .join('');
}

/** Largura em px do texto já saneado, somando o avanço de cada glifo (sem kerning, que só encurta). */
export function measureText(text: string, font: FontRole, size: number): number {
  const table = tables[font];
  let units = 0;
  for (const ch of text) units += table.get(ch) ?? 1000;
  return (units * size) / 1000;
}

/** Saneia e corta com reticências até caber em `maxWidth`. */
export function fitText(raw: string, font: FontRole, size: number, maxWidth: number): string {
  const text = sanitizeForFont(raw, font).trim();
  if (measureText(text, font, size) <= maxWidth) return text;
  const chars = Array.from(text);
  while (chars.length > 0) {
    chars.pop();
    const candidate = `${chars.join('').trimEnd()}${ELLIPSIS}`;
    if (measureText(candidate, font, size) <= maxWidth) return candidate;
  }
  return '';
}
