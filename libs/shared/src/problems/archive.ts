import type { Difficulty } from '../schema/problem';

export const V2_MISSION_IDS = ['url-shortener', 'rate-limiter', 'chat-system', 'news-feed', 'delivery-app'] as const;

export type V2MissionId = (typeof V2_MISSION_IDS)[number];

export type V2MissionTier = 'F1' | 'F2' | 'M1' | 'M2' | 'D1';

export const V2_MISSION_TIER: Record<V2MissionId, V2MissionTier> = {
  'url-shortener': 'F1',
  'rate-limiter': 'F2',
  'chat-system': 'M1',
  'news-feed': 'M2',
  'delivery-app': 'D1',
};

export const V2_MISSION_DIFFICULTY: Record<V2MissionId, Difficulty> = {
  'url-shortener': 'easy',
  'rate-limiter': 'easy',
  'chat-system': 'medium',
  'news-feed': 'medium',
  'delivery-app': 'hard',
};

export const ARCHIVED_PROBLEM_DIFFICULTY = {
  pastebin: 'easy',
  'unique-id-gen': 'easy',
  'distributed-cache': 'easy',
  'notification-system': 'easy',
  'key-value-store': 'easy',
  'search-autocomplete': 'medium',
  instagram: 'medium',
  'google-drive': 'medium',
  'yelp-nearby': 'medium',
  'hotel-booking': 'medium',
  youtube: 'medium',
  'uber-ride': 'medium',
  'tiktok-feed': 'medium',
  'netflix-streaming': 'hard',
  ticketmaster: 'hard',
  'google-maps': 'hard',
  'google-docs': 'hard',
  'stripe-payments': 'hard',
  'zoom-conference': 'hard',
  'doordash-delivery': 'hard',
  'distributed-kafka': 'hard',
  's3-storage': 'hard',
  'distributed-lock': 'hard',
} as const satisfies Record<string, Difficulty>;

export type ArchivedProblemId = keyof typeof ARCHIVED_PROBLEM_DIFFICULTY;

/** The 23 pre-v2 missions that moved to the read-only Archive (MISSOES-V2 §6.1). */
export const ARCHIVED_PROBLEM_IDS = Object.keys(ARCHIVED_PROBLEM_DIFFICULTY) as readonly ArchivedProblemId[];

const ARCHIVED = new Set<string>(ARCHIVED_PROBLEM_IDS);
const V2 = new Set<string>(V2_MISSION_IDS);

export function isArchivedProblemId(id: string): id is ArchivedProblemId {
  return ARCHIVED.has(id);
}

export function isV2MissionId(id: string): id is V2MissionId {
  return V2.has(id);
}

/** Pre-v2 difficulty of a mission whose record can predate v2 (archived or kept id). */
export function legacyDifficulty(id: string): Difficulty | undefined {
  if (isArchivedProblemId(id)) return ARCHIVED_PROBLEM_DIFFICULTY[id];
  if (id === 'url-shortener' || id === 'rate-limiter') return 'easy';
  if (id === 'chat-system' || id === 'news-feed') return 'medium';
  return undefined;
}
