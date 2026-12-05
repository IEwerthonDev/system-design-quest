import { normalizeGraph, type ArchitectureGraph, type Verdict } from '@sdq/shared';
import { SHARE_MAX_EDGES, SHARE_MAX_NODES } from '../share/codec';

/** Sealed snapshots of the canvas per quest (AD-052). Client-local only. */
export interface DesignVersion {
  id: string;
  name: string;
  createdAt: string;
  graph: ArchitectureGraph;
  judge?: { score: number; verdict: Verdict };
}

export const VERSIONS_KEY_PREFIX = 'sdq-versions:';
export const VERSIONS_CAP = 12;
export const VERSION_MAX_BYTES = 200 * 1024;

export type SealResult =
  | { ok: true; version: DesignVersion; versions: DesignVersion[] }
  | { ok: false; reason: 'oversize' | 'empty' };

function store(storage?: Storage): Storage | null {
  if (storage) return storage;
  return typeof localStorage === 'undefined' ? null : localStorage;
}

export function versionsKey(scope: string): string {
  return `${VERSIONS_KEY_PREFIX}${scope}`;
}

function isVersion(v: unknown): v is DesignVersion {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  const g = r.graph as Record<string, unknown> | undefined;
  return (
    typeof r.id === 'string' &&
    typeof r.name === 'string' &&
    typeof r.createdAt === 'string' &&
    !!g &&
    Array.isArray(g.nodes) &&
    Array.isArray(g.edges)
  );
}

export function loadVersions(scope: string, storage?: Storage): DesignVersion[] {
  const target = store(storage);
  if (!target) return [];
  try {
    const raw = target.getItem(versionsKey(scope));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { versions?: unknown };
    return Array.isArray(parsed.versions) ? parsed.versions.filter(isVersion) : [];
  } catch {
    return [];
  }
}

function save(scope: string, versions: DesignVersion[], storage?: Storage): void {
  store(storage)?.setItem(versionsKey(scope), JSON.stringify({ versions }));
}

/** Oldest unjudged goes first; judged versions are evicted last. */
export function evict(versions: DesignVersion[], cap = VERSIONS_CAP): DesignVersion[] {
  const out = [...versions];
  while (out.length > cap) {
    const byAge = out
      .map((v, i) => ({ v, i }))
      .sort((x, y) => Number(Boolean(x.v.judge)) - Number(Boolean(y.v.judge)) || x.v.createdAt.localeCompare(y.v.createdAt));
    out.splice(byAge[0]!.i, 1);
  }
  return out;
}

export function snapshotGraph(graph: ArchitectureGraph): ArchitectureGraph {
  const g = normalizeGraph(graph);
  return { ...g, simulation: { ...g.simulation!, running: false } };
}

export function formatClock(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function sealVersion(
  scope: string,
  graph: ArchitectureGraph,
  opts: { name?: string; judge?: DesignVersion['judge']; now?: () => Date; storage?: Storage } = {},
): SealResult {
  const snap = snapshotGraph(graph);
  if (snap.nodes.length === 0) return { ok: false, reason: 'empty' };
  if (snap.nodes.length > SHARE_MAX_NODES || snap.edges.length > SHARE_MAX_EDGES) return { ok: false, reason: 'oversize' };
  if (JSON.stringify(snap).length > VERSION_MAX_BYTES) return { ok: false, reason: 'oversize' };
  const existing = loadVersions(scope, opts.storage);
  const at = (opts.now ?? (() => new Date()))();
  const createdAt = at.toISOString();
  const seq = existing.reduce((max, v) => Math.max(max, Number(/^v(\d+)/.exec(v.name)?.[1] ?? 0)), 0) + 1;
  const version: DesignVersion = {
    id: `v-${at.getTime().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    name: opts.name ?? `v${seq} · ${formatClock(createdAt)}`,
    createdAt,
    graph: snap,
    ...(opts.judge ? { judge: opts.judge } : {}),
  };
  const versions = evict([...existing, version]);
  save(scope, versions, opts.storage);
  return { ok: true, version, versions };
}

export function renameVersion(scope: string, id: string, name: string, storage?: Storage): DesignVersion[] {
  const trimmed = name.trim().slice(0, 60);
  const versions = loadVersions(scope, storage).map((v) => (v.id === id && trimmed ? { ...v, name: trimmed } : v));
  save(scope, versions, storage);
  return versions;
}

export function deleteVersion(scope: string, id: string, storage?: Storage): DesignVersion[] {
  const versions = loadVersions(scope, storage).filter((v) => v.id !== id);
  save(scope, versions, storage);
  return versions;
}
