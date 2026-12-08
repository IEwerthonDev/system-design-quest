import type { ArchitectureGraph } from '@sdq/shared';

/** Space between layers along the request flow, and between siblings in a layer (world units). */
export const FLOW_LAYER_GAP = 300;
export const FLOW_SIBLING_GAP = 200;

/**
 * Lays a prebuilt drawing (a sheet's reference, the daily diagnosis, the combat opening) out along the
 * request flow: each node sits one layer after the deepest node that calls it, siblings stacked and
 * centred. The fixtures are packed in a grid for tests, which on a phone (portrait turns the flow
 * top-to-bottom) leaves the cards touching. Cycles are cut at the first back edge.
 */
export function flowLayout(graph: ArchitectureGraph): ArchitectureGraph {
  const ids = graph.nodes.map((n) => n.id);
  const incoming = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const e of graph.edges) incoming.get(e.to)?.push(e.from);
  const layer = new Map<string, number>();
  const visiting = new Set<string>();
  const depth = (id: string): number => {
    const known = layer.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const parents = (incoming.get(id) ?? []).filter((p) => incoming.has(p));
    const d = parents.length === 0 ? 0 : Math.max(...parents.map(depth)) + 1;
    visiting.delete(id);
    layer.set(id, d);
    return d;
  };
  for (const id of ids) depth(id);
  const byLayer = new Map<number, string[]>();
  for (const id of ids) {
    const d = layer.get(id) ?? 0;
    byLayer.set(d, [...(byLayer.get(d) ?? []), id]);
  }
  const position = new Map<string, { x: number; y: number }>();
  for (const [d, members] of byLayer) {
    members.forEach((id, i) => position.set(id, { x: d * FLOW_LAYER_GAP, y: (i - (members.length - 1) / 2) * FLOW_SIBLING_GAP }));
  }
  return {
    ...graph,
    nodes: graph.nodes.map((n) => ({ ...n, position: { ...n.position, ...position.get(n.id)! } })),
  };
}
