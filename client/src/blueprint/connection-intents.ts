import type { ComponentType } from '@sdq/shared';

export type EdgeShortLabel = 'REQ' | 'DB' | 'CACHE';

export type ConnectionIntentId =
  | 'req'
  | 'db-default'
  | 'db-origin-fallback'
  | 'cache';

export interface ConnectionIntentOption {
  id: ConnectionIntentId;
  shortLabel: EdgeShortLabel;
  /** i18n keys (AD-024): the popover renders them in the player's language. */
  roleKey: string;
  descriptionKey: string;
}

export const CONNECTION_INTENTS: ConnectionIntentOption[] = [
  {
    id: 'req',
    shortLabel: 'REQ',
    roleKey: 'edge.intent.role.req',
    descriptionKey: 'edge.intent.desc.req',
  },
  {
    id: 'db-default',
    shortLabel: 'DB',
    roleKey: 'edge.intent.role.dbDefault',
    descriptionKey: 'edge.intent.desc.dbDefault',
  },
  {
    id: 'db-origin-fallback',
    shortLabel: 'DB',
    roleKey: 'edge.intent.role.dbOriginFallback',
    descriptionKey: 'edge.intent.desc.dbOriginFallback',
  },
  {
    id: 'cache',
    shortLabel: 'CACHE',
    roleKey: 'edge.intent.role.cache',
    descriptionKey: 'edge.intent.desc.cache',
  },
];

const CACHE_DESTINATIONS = new Set<ComponentType>(['cache_redis', 'cdn']);
const DB_DESTINATIONS = new Set<ComponentType>([
  'sql_db',
  'nosql_db',
  'object_storage',
  'search_engine',
]);

/** Session memory: which DB menu row was last chosen per edge (UI only). */
const dbIntentByEdge = new Map<string, 'db-default' | 'db-origin-fallback'>();

export function rememberDbIntentRole(
  edgeId: string,
  intentId: 'db-default' | 'db-origin-fallback',
): void {
  dbIntentByEdge.set(edgeId, intentId);
}

export function clearDbIntentRole(edgeId: string): void {
  dbIntentByEdge.delete(edgeId);
}

export function defaultLabelForDestination(type: ComponentType): EdgeShortLabel {
  if (CACHE_DESTINATIONS.has(type)) return 'CACHE';
  if (DB_DESTINATIONS.has(type)) return 'DB';
  return 'REQ';
}

export function resolveMenuSelection(
  edgeLabel: string | undefined,
  edgeId?: string,
): ConnectionIntentId | 'custom' | null {
  if (edgeLabel == null || edgeLabel === '') return null;
  if (edgeLabel === 'REQ') return 'req';
  if (edgeLabel === 'CACHE') return 'cache';
  if (edgeLabel === 'DB') {
    if (edgeId) {
      const remembered = dbIntentByEdge.get(edgeId);
      if (remembered) return remembered;
    }
    return 'db-default';
  }
  return 'custom';
}

export function shortLabelForIntentId(id: ConnectionIntentId): EdgeShortLabel {
  const opt = CONNECTION_INTENTS.find((o) => o.id === id);
  if (!opt) throw new Error(`Unknown intent id: ${id}`);
  return opt.shortLabel;
}
