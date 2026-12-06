import { brokenAnchors, componentDisplayName, sealableGraph, type ArchitectureGraph, type ComponentNode, type ComponentType } from '@sdq/shared';
import type { TrackFn } from '../analytics/track';
import { getLocale } from '../i18n/locale';
import { tReplace } from '../i18n/t';
import { curseName, type RogueController } from './rogue-controller';

function broken(graph: ArchitectureGraph, c: RogueController): string[] {
  const checked = sealableGraph(graph, c.rules);
  return checked.ok ? brokenAnchors(checked.graph, c.state().curses) : [];
}

/**
 * Juramento (spec §5.4, RG-05.1–2): deleting the last node that keeps an active curse's anchor is refused
 * with the curse's name. Anchors already broken before the delete do not block unrelated deletes.
 */
export function juramentoGuard(c: RogueController, getGraph: () => ArchitectureGraph, emit: TrackFn): (node: ComponentNode, after: ArchitectureGraph) => string | null {
  return (node, after) => {
    if (c.state().curses.length === 0) return null;
    const before = new Set(broken(getGraph(), c));
    const curseId = broken(after, c).find((id) => !before.has(id));
    if (!curseId) return null;
    emit('rogue_blocked_delete', { curseId });
    return tReplace('rogue.oath.blocked', { curse: curseName(curseId as Parameters<typeof curseName>[0], getLocale()), name: node.label });
  };
}

/** Text for a locked type the player tried to add (RG-02.1). */
export function lockedRefusal(type: ComponentType): string {
  return tReplace('rogue.locked.refused', { name: componentDisplayName(type) });
}
