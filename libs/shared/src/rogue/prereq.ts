import { getComponentMeta } from '../catalog/component-catalog';
import type { ArchitectureGraph, ComponentNode, MqDurability } from '../schema/architecture-graph';
import type { ComponentCategory, ComponentType } from '../schema/component-types';
import { normalizeGraph } from '../schema/normalize-graph';
import { roleOf, propagate } from '../simulation/traffic-flow';
import type { FlowRole } from '../simulation/component-profiles';

export type Locale = 'pt' | 'en';

export type NodeSel = { type: ComponentType | readonly ComponentType[] } | { category: ComponentCategory } | { role: FlowRole };

export type ConfigPred =
  | { kind: 'sql_db'; replicationFactorMin?: number; replicationFactorMax?: number; shardCountMin?: number }
  | { kind: 'shards'; min: number }
  | { kind: 'lb'; healthCheck: boolean }
  | { kind: 'api_gateway'; retryMaxMin: number }
  | { kind: 'worker'; dlq: boolean }
  | { kind: 'queue'; durability: MqDurability }
  | { kind: 'cache'; hitRateMax: number };

export type NodeFilter = NodeSel & { config?: ConfigPred; replicasMin?: number };

export type Pred =
  | { all: readonly Pred[] }
  | { any: readonly Pred[] }
  | { not: Pred }
  | { has: NodeFilter; min?: number }
  | { onPath: NodeFilter; path: 'read' | 'write' }
  | { downstreamOf: NodeSel; target: NodeFilter }
  | { incoming: NodeFilter }
  | { workload: { writeShareMin: number } }
  | { round: { min: number } }
  | { purseUseMin: number }
  | { unlockedMin: number }
  | { always: true };

export interface PrereqContext {
  graph: ArchitectureGraph;
  readPath: ReadonlySet<string>;
  writePath: ReadonlySet<string>;
  round: number;
  /** Cost / ceiling of the last wave. */
  purseUse: number;
  unlocked: readonly ComponentType[];
  readRatio: number;
}

export interface PrereqOptions {
  round?: number;
  purseUse?: number;
  unlocked?: readonly ComponentType[];
  readRatio?: number;
}

function reached(graph: ArchitectureGraph, ingress: { r: number; w: number }, side: 'r' | 'w'): Set<string> {
  if (graph.nodes.length === 0) return new Set();
  const { flows } = propagate(graph, ingress, {});
  return new Set(graph.nodes.filter((n) => roleOf(n) !== 'source' && (flows[n.id]?.offered[side] ?? 0) > 1e-9).map((n) => n.id));
}

/** Read and write paths use the engine's own routing (cache-aside: a node is on the read path only if reads reach it). */
export function buildPrereqContext(graph: ArchitectureGraph, opts: PrereqOptions = {}): PrereqContext {
  const g = normalizeGraph(graph);
  return {
    graph: g,
    readPath: reached(g, { r: 1000, w: 0 }, 'r'),
    writePath: reached(g, { r: 0, w: 1000 }, 'w'),
    round: opts.round ?? 1,
    purseUse: opts.purseUse ?? 0,
    unlocked: opts.unlocked ?? [],
    readRatio: opts.readRatio ?? 80,
  };
}

function typesOf(sel: { type: ComponentType | readonly ComponentType[] }): readonly ComponentType[] {
  return typeof sel.type === 'string' ? [sel.type] : sel.type;
}

export function selMatches(sel: NodeSel, node: ComponentNode): boolean {
  if ('type' in sel) return typesOf(sel).includes(node.type);
  if ('category' in sel) return getComponentMeta(node.type).category === sel.category;
  return roleOf(node) === sel.role;
}

function configMatches(pred: ConfigPred, node: ComponentNode): boolean {
  const c = node.config;
  switch (pred.kind) {
    case 'sql_db':
      return (
        c?.kind === 'sql_db' &&
        c.replicationFactor >= (pred.replicationFactorMin ?? 0) &&
        c.replicationFactor <= (pred.replicationFactorMax ?? Infinity) &&
        c.shardCount >= (pred.shardCountMin ?? 0)
      );
    case 'shards':
      return (c?.kind === 'sql_db' || c?.kind === 'nosql_db') && c.shardCount >= pred.min;
    case 'lb':
      return c?.kind === 'lb' && c.healthCheck === pred.healthCheck;
    case 'api_gateway':
      return c?.kind === 'api_gateway' && c.retryMax >= pred.retryMaxMin;
    case 'worker':
      return c?.kind === 'worker' && c.dlq === pred.dlq;
    case 'queue':
      return (c?.kind === 'mq' || c?.kind === 'kafka') && c.durability === pred.durability;
    case 'cache':
      return c?.kind === 'cache' && c.hitRate <= pred.hitRateMax;
  }
}

export function filterMatches(filter: NodeFilter, node: ComponentNode): boolean {
  if (!selMatches(filter, node)) return false;
  if (filter.replicasMin != null && Math.max(1, node.replicas ?? 1) < filter.replicasMin) return false;
  return filter.config == null || configMatches(filter.config, node);
}

/** Nodes of the context graph that pass the filter, in id order (target candidates). */
export function nodesMatching(filter: NodeFilter, ctx: PrereqContext, path?: 'read' | 'write'): ComponentNode[] {
  const onPath = path === 'read' ? ctx.readPath : path === 'write' ? ctx.writePath : null;
  return ctx.graph.nodes
    .filter((n) => filterMatches(filter, n) && (onPath == null || onPath.has(n.id)))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function downstream(ctx: PrereqContext, from: string): Set<string> {
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length > 0) {
    const id = stack.pop()!;
    for (const e of ctx.graph.edges) {
      if (e.from === id && !seen.has(e.to)) {
        seen.add(e.to);
        stack.push(e.to);
      }
    }
  }
  return seen;
}

export function matches(pred: Pred, ctx: PrereqContext): boolean {
  if ('all' in pred) return pred.all.every((p) => matches(p, ctx));
  if ('any' in pred) return pred.any.some((p) => matches(p, ctx));
  if ('not' in pred) return !matches(pred.not, ctx);
  if ('has' in pred) return nodesMatching(pred.has, ctx).length >= (pred.min ?? 1);
  if ('onPath' in pred) return nodesMatching(pred.onPath, ctx, pred.path).length > 0;
  if ('downstreamOf' in pred) {
    return ctx.graph.nodes.some((n) => selMatches(pred.downstreamOf, n) && [...downstream(ctx, n.id)].some((id) => {
      const t = ctx.graph.nodes.find((m) => m.id === id);
      return t != null && filterMatches(pred.target, t);
    }));
  }
  if ('incoming' in pred) {
    const fed = new Set(ctx.graph.edges.map((e) => e.to));
    return ctx.graph.nodes.some((n) => fed.has(n.id) && roleOf(n) !== 'source' && filterMatches(pred.incoming, n));
  }
  if ('workload' in pred) return (100 - ctx.readRatio) / 100 >= pred.workload.writeShareMin;
  if ('round' in pred) return ctx.round >= pred.round.min;
  if ('purseUseMin' in pred) return ctx.purseUse >= pred.purseUseMin;
  if ('unlockedMin' in pred) return ctx.unlocked.length >= pred.unlockedMin;
  return true;
}

const ROLE_TEXT: Record<FlowRole, [string, string]> = {
  source: ['cliente', 'client'],
  distributor: ['nó de tráfego', 'traffic node'],
  edge_cache: ['cache de borda', 'edge cache'],
  cache: ['cache', 'cache'],
  compute: ['nó de computação', 'compute node'],
  store: ['banco ou armazenamento', 'database or storage'],
  queue: ['fila', 'queue'],
  consumer: ['consumidor', 'consumer'],
  sink: ['observabilidade', 'observability'],
};

const CATEGORY_TEXT: Record<ComponentCategory, [string, string]> = {
  client: ['cliente', 'client'],
  edge: ['nó de borda', 'edge node'],
  traffic: ['nó de tráfego', 'traffic node'],
  compute: ['nó de computação', 'compute node'],
  data: ['nó de dados', 'data node'],
  messaging: ['nó de mensageria', 'messaging node'],
  observability: ['nó de observabilidade', 'observability node'],
  security: ['nó de segurança', 'security node'],
};

function pick(locale: Locale, pt: string, en: string): string {
  return locale === 'pt' ? pt : en;
}

function selText(sel: NodeSel, locale: Locale): string {
  if ('type' in sel) return typesOf(sel).map((t) => getComponentMeta(t).label).join(pick(locale, ' ou ', ' or '));
  if ('category' in sel) return CATEGORY_TEXT[sel.category][locale === 'pt' ? 0 : 1];
  return ROLE_TEXT[sel.role][locale === 'pt' ? 0 : 1];
}

function configText(c: ConfigPred, locale: Locale): string {
  switch (c.kind) {
    case 'sql_db': {
      const parts: string[] = [];
      if (c.replicationFactorMin != null) parts.push(pick(locale, `com réplicas (fator ≥ ${c.replicationFactorMin})`, `with replicas (factor ≥ ${c.replicationFactorMin})`));
      if (c.replicationFactorMax != null) parts.push(pick(locale, `sem réplicas (fator ≤ ${c.replicationFactorMax})`, `without replicas (factor ≤ ${c.replicationFactorMax})`));
      if (c.shardCountMin != null) parts.push(pick(locale, `com ≥ ${c.shardCountMin} shards`, `with ≥ ${c.shardCountMin} shards`));
      return parts.join(pick(locale, ' e ', ' and '));
    }
    case 'shards':
      return pick(locale, `com ≥ ${c.min} shards`, `with ≥ ${c.min} shards`);
    case 'lb':
      return c.healthCheck ? pick(locale, 'com health check', 'with health check') : pick(locale, 'sem health check', 'without health check');
    case 'api_gateway':
      return pick(locale, `com ≥ ${c.retryMaxMin} retries`, `with ≥ ${c.retryMaxMin} retries`);
    case 'worker':
      return c.dlq ? pick(locale, 'com DLQ', 'with a DLQ') : pick(locale, 'sem DLQ', 'without a DLQ');
    case 'queue':
      return c.durability === 'memory' ? pick(locale, 'só em memória', 'in memory only') : pick(locale, 'em disco', 'on disk');
    case 'cache':
      return pick(locale, `com hit rate ≤ ${c.hitRateMax} %`, `with hit rate ≤ ${c.hitRateMax}%`);
  }
}

function filterText(f: NodeFilter, locale: Locale): string {
  const parts = [selText(f, locale)];
  if (f.replicasMin != null) parts.push(pick(locale, `com ≥ ${f.replicasMin} réplicas`, `with ≥ ${f.replicasMin} replicas`));
  if (f.config) parts.push(configText(f.config, locale));
  return parts.join(' ');
}

function hasText(p: { has: NodeFilter; min?: number }, locale: Locale): string {
  const count = p.min != null && p.min > 1 ? `${p.min} × ` : '';
  return count + filterText(p.has, locale);
}

/** Player-facing text generated from the same predicate the generators use (RG-07.3). */
export function describePrereq(pred: Pred, locale: Locale): string {
  if ('all' in pred) return pred.all.map((p) => describePrereq(p, locale)).join(pick(locale, ' e ', ' and '));
  if ('any' in pred) return `(${pred.any.map((p) => describePrereq(p, locale)).join(pick(locale, ' ou ', ' or '))})`;
  if ('not' in pred) {
    const inner = pred.not;
    if ('has' in inner) return pick(locale, `sem ${hasText(inner, locale)}`, `no ${hasText(inner, locale)}`);
    return pick(locale, `não: ${describePrereq(inner, locale)}`, `not: ${describePrereq(inner, locale)}`);
  }
  if ('has' in pred) return pick(locale, `${hasText(pred, locale)} no desenho`, `${hasText(pred, locale)} in the design`);
  if ('onPath' in pred) {
    const path = pred.path === 'read' ? pick(locale, 'leitura', 'read') : pick(locale, 'escrita', 'write');
    return pick(locale, `${filterText(pred.onPath, locale)} no caminho de ${path}`, `${filterText(pred.onPath, locale)} on the ${path} path`);
  }
  if ('downstreamOf' in pred) {
    return pick(locale, `${filterText(pred.target, locale)} depois de ${selText(pred.downstreamOf, locale)}`, `${filterText(pred.target, locale)} after ${selText(pred.downstreamOf, locale)}`);
  }
  if ('incoming' in pred) return pick(locale, `${filterText(pred.incoming, locale)} com conexão de entrada`, `${filterText(pred.incoming, locale)} with an incoming connection`);
  if ('workload' in pred) {
    const pct = Math.round(pred.workload.writeShareMin * 100);
    return pick(locale, `escritas ≥ ${pct} % da carga`, `writes ≥ ${pct}% of the load`);
  }
  if ('round' in pred) return pick(locale, `a partir da rodada ${pred.round.min}`, `from round ${pred.round.min}`);
  if ('purseUseMin' in pred) {
    const pct = Math.round(pred.purseUseMin * 100);
    return pick(locale, `custo ≥ ${pct} % do teto`, `cost ≥ ${pct}% of the ceiling`);
  }
  if ('unlockedMin' in pred) return pick(locale, `Grimório com ≥ ${pred.unlockedMin} tipos`, `Grimoire with ≥ ${pred.unlockedMin} types`);
  return pick(locale, 'sempre', 'always');
}
