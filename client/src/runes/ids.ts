import { getComponentsForTier } from '../../../libs/shared/src/catalog/component-catalog';
import { RUNES_INDEX_PATH } from './paths';
import type { ComponentCategory, ComponentType } from '../../../libs/shared/src/schema/component-types';

export type RuneLocale = 'pt-BR' | 'en';

/** Same school order as the Grimório (palette.ts). */
export const RUNE_CATEGORY_ORDER: readonly ComponentCategory[] = ['client', 'edge', 'traffic', 'compute', 'data', 'messaging', 'observability', 'security'];

/** Every rune of the Grimório, school by school. A type added to the catalog lands here and the sheet test fails until it has a sheet. */
export const RUNE_IDS: readonly ComponentType[] = RUNE_CATEGORY_ORDER.flatMap((category) =>
  getComponentsForTier(2)
    .filter((meta) => meta.category === category)
    .map((meta) => meta.type),
);

const RUNE_SET: ReadonlySet<string> = new Set(RUNE_IDS);

export function isRuneId(id: string | null | undefined): id is ComponentType {
  return typeof id === 'string' && RUNE_SET.has(id);
}

export { RUNES_INDEX_PATH };

export function runesIndexPath(locale: RuneLocale): string {
  return RUNES_INDEX_PATH[locale];
}

/** Public page of one rune: `/runas/waf`, `/en/runes/waf`. */
export function runePath(id: ComponentType, locale: RuneLocale): string {
  return `${RUNES_INDEX_PATH[locale]}/${id}`;
}

/** File the build writes for each page (vercel.json rewrites the clean path to it). */
export function runeFile(id: ComponentType | null, locale: RuneLocale): string {
  const base = locale === 'en' ? 'en/runes' : 'runas';
  return id ? `${base}/${id}.html` : `${base}.html`;
}

/** Which page a path asks for: the index (`id: null`), one rune, or nothing. */
export function runePageOf(pathname: string): { id: ComponentType | null; locale: RuneLocale } | null {
  const clean = pathname.replace(/\.html$/, '').replace(/\/+$/, '');
  for (const locale of ['pt-BR', 'en'] as const) {
    const base = RUNES_INDEX_PATH[locale];
    if (clean === base) return { id: null, locale };
    if (clean.startsWith(`${base}/`)) {
      const id = clean.slice(base.length + 1);
      return isRuneId(id) ? { id, locale } : null;
    }
  }
  return null;
}
