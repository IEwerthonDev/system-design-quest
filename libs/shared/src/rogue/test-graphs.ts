import type { ArchitectureGraph, ComponentConfig, ComponentNode } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { defaultConfigForType } from '../schema/normalize-graph';

type NodeSpec = [id: string, type: ComponentType, replicas?: number, config?: Partial<ComponentConfig>];

/** Small drawings for the Ultimato tests: nodes as tuples, edges as "from>to". */
export function drawing(nodes: NodeSpec[], edges: string[]): ArchitectureGraph {
  return {
    nodes: nodes.map(([id, type, replicas, config], i): ComponentNode => ({
      id,
      type,
      label: id,
      replicas: replicas ?? 1,
      ...(config ? { config: { ...defaultConfigForType(type), ...config } as ComponentConfig } : {}),
      position: { x: i * 120, y: 0 },
    })),
    edges: edges.map((e, i) => {
      const [from, to] = e.split('>') as [string, string];
      return { id: `e${i}`, from, to, direction: 'forward' as const };
    }),
    simulation: { running: false, speed: 1, traffic: 1, readRatio: 80, rps: 3000, readRps: 2400, writeRps: 600 },
  };
}

export const START = drawing(
  [['client', 'client_web'], ['lb', 'load_balancer'], ['app', 'app_server', 2], ['sql', 'sql_db']],
  ['client>lb', 'lb>app', 'app>sql'],
);

export const CACHED = drawing(
  [['client', 'client_web'], ['lb', 'load_balancer'], ['app', 'app_server', 3], ['cache', 'cache_redis'], ['sql', 'sql_db']],
  ['client>lb', 'lb>app', 'app>cache', 'app>sql'],
);
