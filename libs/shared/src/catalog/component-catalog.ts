import type { ComponentCategory, ComponentType, ComponentTypeMeta } from '../schema/component-types';
import { TIER_1_COMPONENTS, TIER_1_TYPES } from './mvp-tier-1';
import { TIER_2_ADDITIONS, TIER_2_ADDITION_TYPES } from './mvp-tier-2';

export { TIER_1_TYPES };
export { TIER_2_ADDITION_TYPES };
export const TIER_2_TYPES = [...TIER_1_TYPES, ...TIER_2_ADDITION_TYPES] as const;

export type CatalogTier = 1 | 2 | 3;

export type RuneRarity = 'normal' | 'magic' | 'rare' | 'unique';

/** Rarity follows category and encodes operational weight (docs/design/DESIGN.md §C). */
export const CATEGORY_RARITY: Readonly<Record<ComponentCategory, RuneRarity>> = {
  client: 'normal',
  observability: 'normal',
  edge: 'magic',
  traffic: 'magic',
  security: 'magic',
  compute: 'rare',
  messaging: 'rare',
  data: 'unique',
};

export function rarityOfCategory(category: ComponentCategory): RuneRarity {
  return CATEGORY_RARITY[category];
}

const TIER_CATALOG: Partial<Record<CatalogTier, readonly ComponentTypeMeta[]>> = {
  1: TIER_1_COMPONENTS,
  2: [...TIER_1_COMPONENTS, ...TIER_2_ADDITIONS],
};

const metaByType = new Map<ComponentType, ComponentTypeMeta>(
  (TIER_CATALOG[2] ?? []).map((meta) => [meta.type, meta]),
);

export function getComponentsForTier(tier: CatalogTier): readonly ComponentTypeMeta[] {
  const catalog = TIER_CATALOG[tier];
  if (!catalog) {
    throw new Error(`Unsupported catalog tier: ${tier}`);
  }
  return catalog;
}

export function getComponentMeta(type: ComponentType): ComponentTypeMeta {
  const meta = metaByType.get(type);
  if (!meta) {
    throw new Error(`Unknown component type: ${type}`);
  }
  return meta;
}

/** Player-facing name for a component type; unknown ids are turned into words instead of shown raw. */
export function componentDisplayName(type: string): string {
  const meta = metaByType.get(type as ComponentType);
  if (meta) {
    return meta.label;
  }
  return type
    .split(/[_-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function getComponentsByCategory(
  tier: CatalogTier,
): ReadonlyMap<ComponentCategory, readonly ComponentTypeMeta[]> {
  const grouped = new Map<ComponentCategory, ComponentTypeMeta[]>();

  for (const meta of getComponentsForTier(tier)) {
    const list = grouped.get(meta.category) ?? [];
    list.push(meta);
    grouped.set(meta.category, list);
  }

  return grouped;
}
