import { getComponentMeta, type ArchitectureGraph, type ComponentNode } from '@sdq/shared';

function safeId(id: string, used: Map<string, string>): string {
  const existing = used.get(id);
  if (existing) return existing;
  let base = id.replace(/[^A-Za-z0-9_]/g, '_');
  if (!/^[A-Za-z]/.test(base)) base = `n_${base}`;
  let candidate = base;
  let i = 2;
  const taken = new Set(used.values());
  while (taken.has(candidate)) candidate = `${base}_${i++}`;
  used.set(id, candidate);
  return candidate;
}

function quote(text: string): string {
  return text.replace(/"/g, '#quot;').replace(/[\r\n]+/g, ' ');
}

function nodeText(node: ComponentNode): string {
  let kind = '';
  try {
    kind = getComponentMeta(node.type).label;
  } catch {
    kind = node.type;
  }
  const replicas = (node.replicas ?? 1) > 1 ? ` ×${node.replicas}` : '';
  const head = node.label && node.label !== kind ? `${node.label}<br/>${kind}` : kind;
  return quote(`${head}${replicas}`);
}

/** Read-only Mermaid flowchart of the drawing, left to right like the canvas (Diagrama mode). */
export function graphToMermaid(graph: ArchitectureGraph): string {
  const used = new Map<string, string>();
  const nodes = [...graph.nodes].sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y);
  const lines = ['flowchart LR'];
  for (const node of nodes) lines.push(`  ${safeId(node.id, used)}["${nodeText(node)}"]`);
  const known = new Set(graph.nodes.map((n) => n.id));
  for (const edge of graph.edges) {
    if (!known.has(edge.from) || !known.has(edge.to)) continue;
    const arrow = edge.direction === 'bidirectional' ? '<-->' : '-->';
    const label = edge.label ? `|${quote(edge.label)}|` : '';
    lines.push(`  ${safeId(edge.from, used)} ${arrow}${label} ${safeId(edge.to, used)}`);
  }
  return `${lines.join('\n')}\n`;
}
