import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import { SANDBOX_PROBLEM_ID } from '../schema/normalize-graph';
import { profileOf } from './component-profiles';
import { forwardEdges, isIdempotentWriter, roleOf, type FlowContext, type Rw } from './traffic-flow';

/**
 * Problems whose spec asks for a write done exactly once (tag `idempotency`): the D1 and the archived payments
 * problem. `idempotency.test.ts` keeps this list equal to the tags.
 */
export const EXACTLY_ONCE_PROBLEMS: ReadonlySet<string> = new Set(['delivery-app', 'stripe-payments']);

/**
 * Where a duplicate write is worth a finding (AD-142): the Laboratório and problems that ask for exactly-once.
 * Elsewhere (F1, F2, M1, M2, the Ultimatum and the mentor without context) a rare repeated write is not what the
 * drawing is judged on, and the finding would only add noise to designs that are right.
 */
export function duplicateWritesMatterIn(problemId?: string): boolean {
  return problemId === SANDBOX_PROBLEM_ID || (problemId !== undefined && EXACTLY_ONCE_PROBLEMS.has(problemId));
}

/** Duplicates per original write below this are numerical noise, not a duplicate (0,0001 %). */
export const DUPLICATE_EPSILON = 1e-6;

/** What the engine knows about duplicated writes in one drawing (AD-142). */
export interface DuplicateWrites {
  /** Percent of the writes landing on databases that repeat a write already made. */
  pct: number;
  /** Per node that writes a database: percent of its writes that are repeats, repeats per second and who repeats them. */
  byWriter: Record<string, { pct: number; rps: number; sources: string[] }>;
}

/**
 * Share of the messages a queue hands a consumer twice. At-least-once delivery acknowledges a message only after
 * the consumer finished it, so an instance that dies mid-message gets it delivered again: the share is the
 * consumer instance's downtime (1 − instance availability, 0.5 % for a worker) plus the share failing under chaos.
 * At-most-once never delivers twice (it loses the message instead). Exactly-once on the broker does not cover a
 * write outside it (the database): the consumer still writes again.
 */
export function redeliveryShare(queue: ComponentNode, consumer: ComponentNode, errorRate = 0): number {
  const c = queue.config;
  if (c?.kind === 'mq' && c.delivery === 'at_most_once') return 0;
  return Math.min(1, 1 - profileOf(consumer.type).instanceAvailability + Math.max(0, errorRate));
}

const isDatabase = (n: ComponentNode | undefined) => n?.type === 'sql_db' || n?.type === 'nosql_db';

/**
 * Follows the write flow from the clients to the databases counting copies: a gateway that retries sends
 * `writeAttempts` copies of each write (a retry after a timeout cannot know the first one was written), a queue
 * redelivers to its consumers (`redeliveryShare`), and a service or worker with idempotency collapses every copy
 * of a key into one write. What reaches a database in more than one copy is a duplicate write.
 */
export function duplicateWrites(
  ctx: FlowContext,
  edgeLoad: Record<string, Rw>,
  writeAttempts: Record<string, number>,
  errorRate: Record<string, number> = {},
): DuplicateWrites {
  const copies = new Map<string, number>();
  const sources = new Map<string, Set<string>>();
  const byWriter: DuplicateWrites['byWriter'] = {};
  let landed = 0;
  let repeated = 0;

  for (const id of ctx.order) {
    const node = ctx.nodes.get(id)!;
    let weight = 0;
    let sum = 0;
    const from = new Set<string>();
    for (const e of ctx.incoming.get(id) ?? []) {
      if (ctx.backEdges.has(e.id)) continue;
      const w = edgeLoad[e.id]?.w ?? 0;
      if (w <= 0) continue;
      const pred = ctx.nodes.get(e.from)!;
      let m = copies.get(e.from) ?? 1;
      for (const s of sources.get(e.from) ?? []) from.add(s);
      if (roleOf(pred) === 'queue' && roleOf(node) === 'consumer') {
        const share = redeliveryShare(pred, node, errorRate[id] ?? 0);
        if (share > 0) {
          m *= 1 + share;
          from.add(pred.id);
        }
      }
      weight += w;
      sum += w * m;
    }
    let m = weight > 0 ? sum / weight : 1;
    const c = node.config;
    if (c?.kind === 'api_gateway' && (writeAttempts[id] ?? 1) > 1) {
      m *= writeAttempts[id]!;
      from.add(id);
    }
    if (isIdempotentWriter(node)) {
      m = 1;
      from.clear();
    }
    if (m - 1 < DUPLICATE_EPSILON) {
      m = 1;
      from.clear();
    }
    copies.set(id, m);
    sources.set(id, from);

    if (isDatabase(node)) continue;
    const written = forwardEdges(ctx, id)
      .filter((e) => isDatabase(ctx.nodes.get(e.to)))
      .reduce((s, e) => s + (edgeLoad[e.id]?.w ?? 0), 0);
    if (written <= 0) continue;
    const dupShare = (m - 1) / m;
    landed += written;
    repeated += written * dupShare;
    byWriter[id] = { pct: round3(dupShare * 100), rps: Math.round(written * dupShare * 10) / 10, sources: [...from] };
  }

  return { pct: landed > 0 ? round3((repeated / landed) * 100) : 0, byWriter };
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/**
 * The drawing with idempotency switched off everywhere: what the Ultimatum simulates, preview and wave alike.
 * Ruleset v3 predates the option, and the extra key read would change its waves (AD-083, AD-142).
 */
export function withoutIdempotency(g: ArchitectureGraph): ArchitectureGraph {
  if (!g.nodes.some((n) => (n.config?.kind === 'compute' || n.config?.kind === 'worker') && n.config.idempotency !== undefined)) return g;
  return {
    ...g,
    nodes: g.nodes.map((n) => {
      if ((n.config?.kind !== 'compute' && n.config?.kind !== 'worker') || n.config.idempotency === undefined) return n;
      const config = { ...n.config };
      delete config.idempotency;
      return { ...n, config };
    }),
  };
}
