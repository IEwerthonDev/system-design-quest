import { describe, expect, it } from 'vitest';
import { getComponentsForTier, type ComponentCategory } from '@sdq/shared';
import { CATEGORY_RARITY, RARITY_COLORS, categoryColor } from './tokens';
import { hasGlyph, runeIcon, schoolIcon, uiIcon } from './runes';

const CATEGORIES: ComponentCategory[] = [
  'client',
  'edge',
  'traffic',
  'compute',
  'data',
  'messaging',
  'observability',
  'security',
];

describe('rune glyphs (DESIGN §C)', () => {
  it('every ComponentType has its own rune symbol', () => {
    for (const meta of getComponentsForTier(2)) {
      expect(hasGlyph(`rune-${meta.type}`), meta.type).toBe(true);
      const svg = runeIcon(meta.type);
      expect(svg.getAttribute('data-glyph')).toBe(`rune-${meta.type}`);
      expect(svg.innerHTML.length).toBeGreaterThan(10);
    }
  });

  it('every category has a school glyph, a rarity and one colour shared by palette and cards', () => {
    for (const category of CATEGORIES) {
      expect(hasGlyph(`school-${category}`)).toBe(true);
      expect(schoolIcon(category).getAttribute('aria-hidden')).toBe('true');
      expect(categoryColor(category)).toBe(RARITY_COLORS[CATEGORY_RARITY[category]]);
    }
  });

  it('labelled ui icons are exposed as images', () => {
    const icon = uiIcon('undo', 'x', 'Desfazer');
    expect(icon.getAttribute('role')).toBe('img');
    expect(icon.getAttribute('aria-label')).toBe('Desfazer');
  });

  it('component and school runes use the runas v2 drawing (stroke 1.75, lit node)', () => {
    const rune = runeIcon('cdn');
    expect(rune.getAttribute('stroke-width')).toBe('1.75');
    expect(rune.innerHTML).toContain('var(--rune-node');
    expect(schoolIcon('data').getAttribute('stroke-width')).toBe('1.75');
  });

  it('uses the lighter 16 px drawing at 16 px or less when one exists', () => {
    expect(runeIcon('cdn', 'x', { size: 16 }).getAttribute('data-glyph')).toBe('rune-cdn-16');
    expect(runeIcon('cdn', 'x', { size: 20 }).getAttribute('data-glyph')).toBe('rune-cdn');
    expect(runeIcon('dns', 'x', { size: 16 }).getAttribute('data-glyph')).toBe('rune-dns');
  });
});
