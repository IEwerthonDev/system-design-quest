import { describe, expect, it } from 'vitest';
import { SANDBOX_PROBLEM_ID } from '../schema/normalize-graph';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import {
  SHARE_MAX_NODES,
  SHARE_NOTES_MAX_BYTES,
  SHARE_PUBLISH_MAX_BYTES,
  SHARE_SLUG_LENGTH,
  SHARE_TITLE_MAX_CHARS,
  isShareSlug,
  isSharedDesign,
  makeShareSlug,
  parseSharePublish,
} from './shared-design';
import { computeShareStats, formatCompactNumber } from './share-stats';

const graph: ArchitectureGraph = {
  nodes: [
    { id: 'c', type: 'client_web', label: 'Usuários', position: { x: 0, y: 0 } },
    { id: 'a', type: 'app_server', label: 'App', position: { x: 300, y: 0 } },
  ],
  edges: [{ id: 'e1', from: 'c', to: 'a', direction: 'forward' }],
};

const body = (extra: Record<string, unknown> = {}) => ({ v: 1, problemId: 'url-shortener', graph, ...extra });

describe('parseSharePublish', () => {
  it('accepts a live mission or the Laboratório and normalizes the graph', () => {
    const parsed = parseSharePublish(body({ title: '  Meu   encurtador ' }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.design.title).toBe('Meu encurtador');
    expect(parsed.design.graph.nodes[0]?.replicas).toBe(1);
    expect(parseSharePublish(body({ problemId: SANDBOX_PROBLEM_ID })).ok).toBe(true);
  });

  it('aceita o Outbox Relay com a config normalizada (AD-138)', () => {
    const outbox: ArchitectureGraph = {
      nodes: [
        ...graph.nodes,
        { id: 'db', type: 'sql_db', label: 'Pedidos', position: { x: 600, y: 0 } },
        { id: 'r', type: 'outbox_relay', label: 'Relay', position: { x: 900, y: 0 }, config: { kind: 'outbox', mode: 'polling', pollIntervalMs: 5 } },
        { id: 'q', type: 'kafka', label: 'Eventos', position: { x: 1200, y: 0 } },
      ],
      edges: [...graph.edges, { id: 'e2', from: 'a', to: 'db', direction: 'forward' }, { id: 'e3', from: 'db', to: 'r', direction: 'forward' }, { id: 'e4', from: 'r', to: 'q', direction: 'forward' }],
    };
    const parsed = parseSharePublish(body({ problemId: SANDBOX_PROBLEM_ID, graph: outbox }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.design.graph.nodes.find((n) => n.id === 'r')?.config).toEqual({ kind: 'outbox', mode: 'polling', pollIntervalMs: 50 });
  });

  it('refuses unknown or archived missions, foreign node types and dangling edges', () => {
    expect(parseSharePublish(body({ problemId: 'nope' })).ok).toBe(false);
    expect(parseSharePublish(body({ problemId: 'pastebin' })).ok).toBe(false);
    expect(parseSharePublish(body({ v: 2 })).ok).toBe(false);
    expect(parseSharePublish(body({ graph: { nodes: [{ id: 'x', type: 'rocket', label: 'x', position: { x: 0, y: 0 } }], edges: [] } })).ok).toBe(false);
    expect(parseSharePublish(body({ graph: { nodes: graph.nodes, edges: [{ id: 'e', from: 'c', to: 'ghost', direction: 'forward' }] } })).ok).toBe(false);
    expect(parseSharePublish(null).ok).toBe(false);
    expect(parseSharePublish([]).ok).toBe(false);
  });

  it('enforces the node cap, title length and payload size', () => {
    const many = Array.from({ length: SHARE_MAX_NODES + 1 }, (_, i) => ({ id: `n${i}`, type: 'app_server', label: 'a', position: { x: i, y: 0 } }));
    expect(parseSharePublish(body({ graph: { nodes: many, edges: [] } })).ok).toBe(false);
    expect(parseSharePublish(body({ title: 'x'.repeat(SHARE_TITLE_MAX_CHARS + 1) })).ok).toBe(false);
    expect(parseSharePublish(body({ title: 42 })).ok).toBe(false);
    expect(parseSharePublish(body({ lang: 'fr' })).ok).toBe(false);
    expect(parseSharePublish(body({ lang: 'en' })).ok).toBe(true);
    const fat = Array.from({ length: SHARE_MAX_NODES }, (_, i) => ({ id: `n${i}`, type: 'app_server', label: 'L'.repeat(200), position: { x: i, y: 0 } }));
    const parsed = parseSharePublish(body({ graph: { nodes: fat, edges: [] } }));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toContain(String(SHARE_PUBLISH_MAX_BYTES));
  });

  it('validates notes (AD-126): keeps valid ones, refuses non-lists and oversized ones', () => {
    const notes = [{ id: 'n1', anchor: { kind: 'node', id: 'a' }, text: 'cache aqui' }];
    const parsed = parseSharePublish(body({ notes }));
    expect(parsed.ok && parsed.design.notes).toEqual(notes);
    expect(parseSharePublish(body({ notes: 'x'.repeat(SHARE_NOTES_MAX_BYTES) })).ok).toBe(false);
    expect(parseSharePublish(body({ notes: [{ text: 'x'.repeat(1201) }] })).ok).toBe(false);
    expect(isSharedDesign(parsed.ok ? parsed.design : null)).toBe(true);
    const empty = parseSharePublish(body({ notes: [] }));
    expect(empty.ok && 'notes' in empty.design).toBe(false);
  });
});

describe('share slug', () => {
  it('is 8 base62 characters and skips biased bytes', () => {
    const bytes = [255, 248, 0, 61, 62, 247, 10, 36, 100, 200];
    let i = 0;
    const slug = makeShareSlug(() => bytes[i++ % bytes.length]!);
    expect(slug).toHaveLength(SHARE_SLUG_LENGTH);
    expect(slug.startsWith('0z0')).toBe(true);
    expect(isShareSlug(slug)).toBe(true);
    expect(isShareSlug('abc')).toBe(false);
    expect(isShareSlug('abcd-fgh')).toBe(false);
    expect(isShareSlug('../etc/x')).toBe(false);
  });
});

describe('share stats', () => {
  it('reports the load, served traffic and latency of the drawing', () => {
    const stats = computeShareStats(graph);
    expect(stats.nodes).toBe(2);
    expect(stats.edges).toBe(1);
    expect(stats.loadRps).toBeGreaterThan(0);
    expect(stats.servedRps).toBeLessThanOrEqual(stats.loadRps);
    expect(stats.availabilityPct).toBeGreaterThan(0);
    expect(stats.availabilityPct).toBeLessThanOrEqual(100);
    expect(computeShareStats({ nodes: [], edges: [] }).loadRps).toBe(0);
  });

  it('formats compact numbers per locale', () => {
    expect(formatCompactNumber(950, 'pt-BR')).toBe('950');
    expect(formatCompactNumber(1250, 'pt-BR')).toBe('1,3k');
    expect(formatCompactNumber(1250, 'en')).toBe('1.3k');
    expect(formatCompactNumber(2_500_000, 'en')).toBe('2.5M');
  });
});
