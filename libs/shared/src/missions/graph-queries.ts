import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import type { TypeSet } from './types';

export function typesOf(set: TypeSet): ReadonlySet<ComponentType> {
  return new Set(typeof set === 'string' ? [set] : set);
}

export function nodesOfType(graph: ArchitectureGraph, set: TypeSet): ComponentNode[] {
  const types = typesOf(set);
  return graph.nodes.filter((n) => types.has(n.type));
}

/** Directed adjacency; bidirectional edges count both ways. `allowEdge` filters edges by id. */
export function adjacency(graph: ArchitectureGraph, allowEdge?: (edgeId: string, from: string, to: string) => boolean): Map<string, string[]> {
  const ids = new Set(graph.nodes.map((n) => n.id));
  const adj = new Map<string, string[]>();
  const add = (from: string, to: string) => (adj.get(from) ?? adj.set(from, []).get(from)!).push(to);
  for (const e of graph.edges) {
    if (!ids.has(e.from) || !ids.has(e.to) || e.from === e.to) continue;
    if (!allowEdge || allowEdge(e.id, e.from, e.to)) add(e.from, e.to);
    if (e.direction === 'bidirectional' && (!allowEdge || allowEdge(e.id, e.to, e.from))) add(e.to, e.from);
  }
  return adj;
}

export function hasDirectEdge(graph: ArchitectureGraph, from: TypeSet, to: TypeSet): boolean {
  const a = typesOf(from);
  const b = typesOf(to);
  const typeOf = new Map(graph.nodes.map((n) => [n.id, n.type]));
  for (const [src, targets] of adjacency(graph)) {
    if (!a.has(typeOf.get(src)!)) continue;
    if (targets.some((t) => b.has(typeOf.get(t)!))) return true;
  }
  return false;
}

/** True when some node of `from` reaches some node of `to` without stepping on `blocked` nodes. */
export function reaches(
  adj: Map<string, string[]>,
  fromIds: readonly string[],
  toIds: ReadonlySet<string>,
  blocked: ReadonlySet<string> = new Set(),
): boolean {
  const seen = new Set<string>();
  const stack = fromIds.filter((id) => !blocked.has(id));
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const next of adj.get(id) ?? []) {
      if (toIds.has(next)) return true;
      if (!blocked.has(next) && !seen.has(next)) stack.push(next);
    }
  }
  return false;
}
