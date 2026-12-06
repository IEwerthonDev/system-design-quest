import type { ComponentType } from '../../../libs/shared/src/schema/component-types';

export const RUNE_OPEN_EVENT = 'runes:open';

let pending: Promise<typeof import('./drawer')> | null = null;

/** Opens the rune sheet over whatever is on screen (the canvas stays as it is); `null` opens the index. Loads the sheets on first use. */
export function openRune(id: ComponentType | null, opener?: HTMLElement | null): Promise<void> {
  pending ??= import('./drawer');
  document.dispatchEvent(new CustomEvent(RUNE_OPEN_EVENT, { detail: { id } }));
  return pending.then((m) => m.showRuneDrawer(id, opener ?? (document.activeElement as HTMLElement | null)));
}
