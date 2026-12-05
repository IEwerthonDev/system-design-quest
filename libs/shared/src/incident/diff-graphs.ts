import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import { normalizeGraph } from '../schema/normalize-graph';
import { componentDisplayName } from '../catalog/component-catalog';

export type GraphChange =
  | { kind: 'node_added'; label: string; type: string }
  | { kind: 'node_removed'; label: string; type: string }
  | { kind: 'replicas'; label: string; from: number; to: number }
  | { kind: 'config'; label: string; field: string; from: string; to: string }
  | { kind: 'edge_added'; from: string; to: string }
  | { kind: 'edge_removed'; from: string; to: string };

function labelOf(n: ComponentNode | undefined, id: string): string {
  return n ? n.label?.trim() || componentDisplayName(n.type) : id;
}

function scalar(v: unknown): string {
  return Array.isArray(v) ? v.join(',') : String(v);
}

/** What changed between two drawings, in the words of the incident timeline. */
export function diffGraphs(prevRaw: ArchitectureGraph, nextRaw: ArchitectureGraph): GraphChange[] {
  const prev = normalizeGraph(prevRaw);
  const next = normalizeGraph(nextRaw);
  const before = new Map(prev.nodes.map((n) => [n.id, n]));
  const after = new Map(next.nodes.map((n) => [n.id, n]));
  const changes: GraphChange[] = [];
  for (const n of next.nodes) {
    const old = before.get(n.id);
    if (!old) {
      changes.push({ kind: 'node_added', label: labelOf(n, n.id), type: n.type });
      continue;
    }
    const from = old.replicas ?? 1;
    const to = n.replicas ?? 1;
    if (from !== to) changes.push({ kind: 'replicas', label: labelOf(n, n.id), from, to });
    const a = (old.config ?? {}) as unknown as Record<string, unknown>;
    const b = (n.config ?? {}) as unknown as Record<string, unknown>;
    for (const field of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
      if (field === 'kind') continue;
      if (scalar(a[field]) !== scalar(b[field])) {
        changes.push({ kind: 'config', label: labelOf(n, n.id), field, from: scalar(a[field]), to: scalar(b[field]) });
      }
    }
  }
  for (const n of prev.nodes) {
    if (!after.has(n.id)) changes.push({ kind: 'node_removed', label: labelOf(n, n.id), type: n.type });
  }
  const key = (e: { from: string; to: string }) => `${e.from}->${e.to}`;
  const prevEdges = new Set(prev.edges.map(key));
  const nextEdges = new Set(next.edges.map(key));
  for (const e of next.edges) {
    if (!prevEdges.has(key(e))) changes.push({ kind: 'edge_added', from: labelOf(after.get(e.from), e.from), to: labelOf(after.get(e.to), e.to) });
  }
  for (const e of prev.edges) {
    if (!nextEdges.has(key(e))) changes.push({ kind: 'edge_removed', from: labelOf(before.get(e.from), e.from), to: labelOf(before.get(e.to), e.to) });
  }
  return changes;
}
