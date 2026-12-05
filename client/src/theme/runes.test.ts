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
});
