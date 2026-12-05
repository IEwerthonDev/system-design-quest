import type { ArchitectureGraph } from '@sdq/shared';

/** The great F1 design without its cache: every step but "Lembrar o que é lido" holds. */
export function withoutCache(graph: ArchitectureGraph): ArchitectureGraph {
  const cache = graph.nodes.find((n) => n.type === 'cache_redis')!;
  return { ...graph, nodes: graph.nodes.filter((n) => n.id !== cache.id), edges: graph.edges.filter((e) => e.from !== cache.id && e.to !== cache.id) };
}

export function toCanvas(container: HTMLElement): void {
  const click = (id: string) => container.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)?.click();
  click('briefing-start');
  click('estimate-skip');
  click('requirements-advance');
  if (container.querySelector('[data-testid="requirements-warning"]:not([hidden])')) click('requirements-advance');
}

/** Great F1 design with the App Server cut to `replicas`: "Aguentar o link espalhado" is the open step. */
export function withAppReplicas(graph: ArchitectureGraph, replicas: number): ArchitectureGraph {
  return { ...graph, nodes: graph.nodes.map((n) => (n.type === 'app_server' ? { ...n, replicas } : n)) };
}
