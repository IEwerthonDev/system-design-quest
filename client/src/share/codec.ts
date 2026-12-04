import { TIER_2_TYPES, normalizeGraph, type ArchitectureGraph } from '@sdq/shared';

/** Soft upper bound for the encoded hash fragment (~8KB). */
export const SHARE_HASH_SOFT_LIMIT = 8 * 1024;

export const SHARE_HASH_PREFIX = 'sdq1.';

export const SHARE_MAX_NODES = 200;
export const SHARE_MAX_EDGES = 600;
const SHARE_MAX_ID_LENGTH = 128;
const SHARE_MAX_LABEL_LENGTH = 200;

const KNOWN_TYPES = new Set<string>(TIER_2_TYPES);

export interface SharePayload {
  v: 1;
  problemId: string;
  graph: ArchitectureGraph;
}

export type EncodeShareResult =
  | { ok: true; hash: string }
  | { ok: false; reason: 'oversize'; encodedLength: number };

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  const b64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(encoded: string): Uint8Array | null {
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const withPad = padded + '='.repeat(padLen);
    const binary =
      typeof atob === 'function'
        ? atob(withPad)
        : Buffer.from(withPad, 'base64').toString('binary');
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

function utf8Encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function utf8Decode(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

/**
 * Compact-encode a share payload for `location.hash`.
 * Returns oversize when the `#`-prefixed fragment would exceed the soft limit.
 */
export function encodeShare(payload: SharePayload): EncodeShareResult {
  const body: SharePayload = {
    v: 1,
    problemId: payload.problemId,
    graph: normalizeGraph(payload.graph),
  };
  const json = JSON.stringify(body);
  const encoded = `${SHARE_HASH_PREFIX}${toBase64Url(utf8Encode(json))}`;
  // hash includes leading `#` in the URL; measure fragment content length
  if (encoded.length > SHARE_HASH_SOFT_LIMIT) {
    return { ok: false, reason: 'oversize', encodedLength: encoded.length };
  }
  return { ok: true, hash: encoded };
}

export type ShareInspection =
  | { status: 'none' }
  | { status: 'invalid' }
  | { status: 'ok'; payload: SharePayload };

function isShortString(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= max;
}

export function isValidSharedGraph(graph: unknown): graph is ArchitectureGraph {
  if (!graph || typeof graph !== 'object') {
    return false;
  }
  const { nodes, edges } = graph as { nodes?: unknown; edges?: unknown };
  if (!Array.isArray(nodes) || !Array.isArray(edges)) {
    return false;
  }
  if (nodes.length > SHARE_MAX_NODES || edges.length > SHARE_MAX_EDGES) {
    return false;
  }
  const ids = new Set<string>();
  for (const node of nodes) {
    if (!node || typeof node !== 'object') {
      return false;
    }
    const { id, type, label, position } = node as Record<string, unknown>;
    if (!isShortString(id, SHARE_MAX_ID_LENGTH) || ids.has(id)) {
      return false;
    }
    if (typeof type !== 'string' || !KNOWN_TYPES.has(type)) {
      return false;
    }
    if (label != null && (typeof label !== 'string' || label.length > SHARE_MAX_LABEL_LENGTH)) {
      return false;
    }
    if (position != null) {
      const { x, y } = position as Record<string, unknown>;
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        return false;
      }
    }
    ids.add(id);
  }
  for (const edge of edges) {
    if (!edge || typeof edge !== 'object') {
      return false;
    }
    const { id, from, to } = edge as Record<string, unknown>;
    if (!isShortString(id, SHARE_MAX_ID_LENGTH)) {
      return false;
    }
    if (typeof from !== 'string' || typeof to !== 'string' || !ids.has(from) || !ids.has(to)) {
      return false;
    }
  }
  return true;
}

/**
 * Classify a hash fragment: no share link, a broken/untrusted one, or a valid payload.
 * Only node types from the catalog and edges between existing nodes are accepted.
 */
export function inspectShareHash(hash: string): ShareInspection {
  const raw = hash?.startsWith('#') ? hash.slice(1) : (hash ?? '');
  if (!raw.startsWith(SHARE_HASH_PREFIX)) {
    return { status: 'none' };
  }
  const encoded = raw.slice(SHARE_HASH_PREFIX.length);
  if (!encoded || encoded.length > SHARE_HASH_SOFT_LIMIT) {
    return { status: 'invalid' };
  }
  const bytes = fromBase64Url(encoded);
  if (!bytes) {
    return { status: 'invalid' };
  }
  try {
    const parsed = JSON.parse(utf8Decode(bytes)) as Partial<SharePayload>;
    if (parsed.v !== 1 || !isShortString(parsed.problemId, SHARE_MAX_ID_LENGTH)) {
      return { status: 'invalid' };
    }
    if (!isValidSharedGraph(parsed.graph)) {
      return { status: 'invalid' };
    }
    return {
      status: 'ok',
      payload: { v: 1, problemId: parsed.problemId, graph: normalizeGraph(parsed.graph) },
    };
  } catch {
    return { status: 'invalid' };
  }
}

/**
 * Decode a share hash fragment (`#sdq1.…` or raw `sdq1.…`).
 * Malformed, wrong version or untrusted graph → null.
 */
export function decodeShare(hash: string): SharePayload | null {
  const result = inspectShareHash(hash);
  return result.status === 'ok' ? result.payload : null;
}

/** Remove the share fragment from the address bar without adding a history entry. */
export function clearShareHash(
  loc: Location = window.location,
  history: Pick<History, 'replaceState'> | undefined = typeof window !== 'undefined'
    ? window.history
    : undefined,
): void {
  if (!loc.hash?.replace(/^#/, '').startsWith(SHARE_HASH_PREFIX)) {
    return;
  }
  const path = `${loc.pathname ?? ''}${loc.search ?? ''}`;
  if (history) {
    history.replaceState(null, '', path || '/');
  } else {
    loc.hash = '';
  }
}

/** Write share hash to location (no-op when oversize). */
export function applyShareHash(
  payload: SharePayload,
  loc: Location = window.location,
): EncodeShareResult {
  const result = encodeShare(payload);
  if (result.ok) {
    loc.hash = result.hash;
  }
  return result;
}

/** Read share payload from location.hash; malformed → null. */
export function readShareFromLocation(loc: Location = window.location): SharePayload | null {
  return decodeShare(loc.hash);
}
