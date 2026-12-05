import { beforeEach, describe, expect, it } from 'vitest';
import { normalizeGraph, type ArchitectureGraph } from '@sdq/shared';
import { deleteVersion, loadVersions, renameVersion, sealVersion, VERSIONS_CAP, versionsKey } from './versions';

class MemoryStorage implements Storage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

const graph = (n: number): ArchitectureGraph => ({
  nodes: Array.from({ length: n }, (_, i) => ({ id: `n${i}`, type: 'app_server', label: `App ${i}`, position: { x: i * 10, y: 0 } })),
  edges: [],
  simulation: { running: true, speed: 2, traffic: 3, readRatio: 70 },
});

describe('design versions storage (F2)', () => {
  let storage: MemoryStorage;
  let t: number;
  const now = () => new Date(Date.UTC(2026, 11, 5, 14, 32) + (t += 60_000));
  beforeEach(() => {
    storage = new MemoryStorage();
    t = 0;
  });

  it('AC1: sealing stores normalizeGraph(current) with running=false', () => {
    const g = graph(2);
    const r = sealVersion('pastebin', g, { storage, now });
    expect(r.ok).toBe(true);
    const [v] = loadVersions('pastebin', storage);
    const expected = normalizeGraph(g);
    expect(v!.graph).toEqual({ ...expected, simulation: { ...expected.simulation, running: false } });
    expect(v!.name).toMatch(/^v1 · \d\d:\d\d$/);
  });

  it('AC1: keeps at most 12; the 13th evicts the oldest unjudged and keeps judged ones', () => {
    sealVersion('q', graph(1), { storage, now, judge: { score: 80, verdict: 'PASS' }, name: 'Submetida · 10:00' });
    for (let i = 0; i < VERSIONS_CAP - 1; i++) sealVersion('q', graph(1), { storage, now });
    expect(loadVersions('q', storage)).toHaveLength(VERSIONS_CAP);
    const secondOldest = loadVersions('q', storage)[1]!.id;
    sealVersion('q', graph(1), { storage, now });
    const after = loadVersions('q', storage);
    expect(after).toHaveLength(VERSIONS_CAP);
    expect(after.some((v) => v.name === 'Submetida · 10:00')).toBe(true);
    expect(after.some((v) => v.id === secondOldest)).toBe(false);
  });

  it('AC2: a submitted version keeps its score and verdict', () => {
    sealVersion('q', graph(1), { storage, now, name: 'Submetida · 14:33', judge: { score: 88, verdict: 'PASS' } });
    expect(loadVersions('q', storage)[0]).toMatchObject({ name: 'Submetida · 14:33', judge: { score: 88, verdict: 'PASS' } });
  });

  it('keeps quests apart, renames, deletes, and refuses empty or oversized drawings', () => {
    sealVersion('a', graph(1), { storage, now });
    expect(loadVersions('b', storage)).toEqual([]);
    const id = loadVersions('a', storage)[0]!.id;
    expect(renameVersion('a', id, '  com cache  ', storage)[0]!.name).toBe('com cache');
    expect(deleteVersion('a', id, storage)).toEqual([]);
    expect(sealVersion('a', graph(0), { storage, now })).toEqual({ ok: false, reason: 'empty' });
    expect(sealVersion('a', graph(201), { storage, now })).toEqual({ ok: false, reason: 'oversize' });
  });

  it('corrupt JSON reads as an empty list', () => {
    storage.setItem(versionsKey('q'), '{nope');
    expect(loadVersions('q', storage)).toEqual([]);
    storage.setItem(versionsKey('q'), JSON.stringify({ versions: [{ id: 1 }] }));
    expect(loadVersions('q', storage)).toEqual([]);
  });
});
