/** Tetos de entrada iguais aos do link de compartilhamento do client (codec: 200 nós, 600 arestas). */
export const INPUT_LIMITS = {
  maxNodes: 200,
  maxEdges: 600,
  maxListItems: 40,
  maxTextChars: 500,
  maxFindings: 120,
  maxIdChars: 120,
} as const;

/** Mensagem do primeiro teto estourado pelo grafo, ou null. */
export function graphBoundsError(graph: { nodes: unknown[]; edges: unknown[] }): string | null {
  if (graph.nodes.length > INPUT_LIMITS.maxNodes) return `graph has more than ${INPUT_LIMITS.maxNodes} nodes`;
  if (graph.edges.length > INPUT_LIMITS.maxEdges) return `graph has more than ${INPUT_LIMITS.maxEdges} edges`;
  return null;
}

/** Lista de textos curtos (requisitos): até 40 itens de até 500 caracteres. */
export function textListError(name: string, list: string[]): string | null {
  if (list.length > INPUT_LIMITS.maxListItems) return `${name} has more than ${INPUT_LIMITS.maxListItems} items`;
  if (list.some((item) => item.length > INPUT_LIMITS.maxTextChars)) {
    return `${name} items must be up to ${INPUT_LIMITS.maxTextChars} characters`;
  }
  return null;
}
