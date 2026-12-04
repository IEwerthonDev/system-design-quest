import { describe, expect, it, vi } from 'vitest';
import type { ArchitectureGraph } from '@sdq/shared';
import {
  SHARE_HASH_SOFT_LIMIT,
  SHARE_MAX_NODES,
  clearShareHash,
  inspectShareHash,
  applyShareHash,
  decodeShare,
  encodeShare,
  readShareFromLocation,
} from './codec';

const sampleGraph: ArchitectureGraph = {
  nodes: [
    {
      id: 'n1',
      type: 'app_server',
      label: 'App',
      position: { x: 1, y: 2, z: 0 },
    },
  ],
  edges: [],
};

describe('share codec', () => {
  it('roundtrips problemId + graph', () => {
    const encoded = encodeShare({
      v: 1,
      problemId: 'url-shortener',
      graph: sampleGraph,
    });
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) {
      return;
    }
    const decoded = decodeShare(`#${encoded.hash}`);
    expect(decoded).toEqual({
      v: 1,
      problemId: 'url-shortener',
      graph: expect.objectContaining({
        nodes: [expect.objectContaining({ id: 'n1', type: 'app_server' })],
        edges: [],
      }),
    });
  });

  it('refuses oversize payloads near the 8KB soft limit', () => {
    const hugeGraph: ArchitectureGraph = {
      nodes: Array.from({ length: 400 }, (_, i) => ({
        id: `node-${i}-${'x'.repeat(20)}`,
        type: 'app_server' as const,
        label: `Label ${i} ${'y'.repeat(40)}`,
        position: { x: i, y: i, z: 0 },
        implementationNotes: 'n'.repeat(80),
      })),
      edges: [],
    };
    const result = encodeShare({ v: 1, problemId: 'url-shortener', graph: hugeGraph });
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.reason).toBe('oversize');
    expect(result.encodedLength).toBeGreaterThan(SHARE_HASH_SOFT_LIMIT);
  });

  it('ignores malformed hash safely', () => {
    expect(decodeShare('')).toBeNull();
    expect(decodeShare('#random')).toBeNull();
    expect(decodeShare('#sdq1.!!!')).toBeNull();
    expect(decodeShare('#sdq1.eyJ2Ijoid3JvbmciLCJwcm9ibGVtSWQiOiJ4In0')).toBeNull();
  });

  it('applyShareHash writes hash; readShareFromLocation restores', () => {
    const loc = { hash: '' } as Location;
    const result = applyShareHash(
      { v: 1, problemId: 'url-shortener', graph: sampleGraph },
      loc,
    );
    expect(result.ok).toBe(true);
    expect(loc.hash.startsWith('#') || loc.hash.startsWith('sdq1.')).toBe(true);
    // jsdom Location may or may not auto-prefix `#` when assigning hash
    const restored = readShareFromLocation({
      hash: loc.hash.startsWith('#') ? loc.hash : `#${loc.hash}`,
    } as Location);
    expect(restored?.problemId).toBe('url-shortener');
    expect(restored?.graph.nodes).toHaveLength(1);
  });
});

function hashFor(payload: unknown): string {
  const json = JSON.stringify(payload);
  const b64 = Buffer.from(json, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  return `#sdq1.${b64}`;
}

describe('share link validation', () => {
  const node = (id: string, type = 'app_server') => ({
    id,
    type,
    label: id,
    position: { x: 0, y: 0, z: 0 },
  });

  it('reports no share link when the hash is not a share fragment', () => {
    expect(inspectShareHash('')).toEqual({ status: 'none' });
    expect(inspectShareHash('#section')).toEqual({ status: 'none' });
  });

  it('rejects a component type outside the catalog', () => {
    const hash = hashFor({ v: 1, problemId: 'url-shortener', graph: { nodes: [node('a', 'quantum_db')], edges: [] } });
    expect(inspectShareHash(hash)).toEqual({ status: 'invalid' });
    expect(decodeShare(hash)).toBeNull();
  });

  it('rejects edges that point at nodes that do not exist', () => {
    const hash = hashFor({
      v: 1,
      problemId: 'url-shortener',
      graph: { nodes: [node('a')], edges: [{ id: 'e1', from: 'a', to: 'ghost' }] },
    });
    expect(inspectShareHash(hash).status).toBe('invalid');
  });

  it('rejects duplicate node ids', () => {
    const hash = hashFor({ v: 1, problemId: 'url-shortener', graph: { nodes: [node('a'), node('a')], edges: [] } });
    expect(inspectShareHash(hash).status).toBe('invalid');
  });

  it('rejects graphs above the node limit', () => {
    const nodes = Array.from({ length: SHARE_MAX_NODES + 1 }, (_, i) => node(`n${i}`));
    const hash = hashFor({ v: 1, problemId: 'url-shortener', graph: { nodes, edges: [] } });
    expect(inspectShareHash(hash).status).toBe('invalid');
  });

  it('accepts a valid graph with edges between existing catalog nodes', () => {
    const hash = hashFor({
      v: 1,
      problemId: 'url-shortener',
      graph: { nodes: [node('a', 'client_web'), node('b')], edges: [{ id: 'e1', from: 'a', to: 'b' }] },
    });
    const result = inspectShareHash(hash);
    expect(result.status).toBe('ok');
  });

  it('clears the share fragment from the address bar without a new history entry', () => {
    const replaceState = vi.fn();
    const loc = { hash: '#sdq1.abc', pathname: '/', search: '?x=1' } as Location;
    clearShareHash(loc, { replaceState });
    expect(replaceState).toHaveBeenCalledWith(null, '', '/?x=1');
  });
});
