import {
  getMission,
  getProblem,
  listArchivedProblems,
  localizeProblem,
  missionTrack,
  nextMission,
  type Difficulty,
  type Problem,
  type ProgressState,
  type V2MissionId,
  type V2MissionTier,
} from '@sdq/shared';
import type { Locale } from '../i18n/locale';

export interface MissionRef {
  id: V2MissionId;
  tier: V2MissionTier;
  kind: string;
}

export interface StationView extends MissionRef {
  difficulty: Difficulty;
  name: string;
  teaches: string;
  open: boolean;
  sealed: boolean;
  veteran: boolean;
  /** First open, unsealed mission: the one the board puts forward. */
  current: boolean;
  starsEarned: number;
  starsTotal: number;
  bestScore: number | null;
  /** Mission to seal before this one opens (null when open or first). */
  requires: MissionRef | null;
  /** Mission this one opens when sealed (null for the last). */
  unlocks: MissionRef | null;
  problem: Problem;
}

const KIND_ARTICLE_PT: Record<V2MissionTier, string> = { F1: 'o', F2: 'a', M1: 'o', M2: 'o', D1: 'o' };

/** "o Encurtador de links" / "a API que aguenta picos" in PT; just the kind in EN. */
export function kindWithArticle(ref: MissionRef, locale: Locale): string {
  return locale === 'en' ? `the ${ref.kind}` : `${KIND_ARTICLE_PT[ref.tier]} ${ref.kind}`;
}

export function missionRef(id: V2MissionId, locale: Locale): MissionRef {
  const mission = getMission(id)!;
  return { id, tier: mission.tier, kind: mission.kind[locale] };
}

/** The five stations of the track (MISSOES-V2 §3.2), in order, with seals, stars and why a locked one is locked. */
export function missionStations(state: ProgressState, locale: Locale): StationView[] {
  const track = missionTrack(state);
  const current = nextMission(state);
  return track.map((entry, i) => {
    const mission = getMission(entry.id)!;
    const record = state.quests[entry.id];
    const next = track[i + 1];
    return {
      id: entry.id,
      tier: entry.tier,
      kind: mission.kind[locale],
      difficulty: entry.difficulty,
      name: mission.name[locale],
      teaches: mission.teaches.main[locale],
      open: entry.open,
      sealed: entry.sealed,
      veteran: entry.veteran,
      current: entry.id === current,
      starsEarned: Math.min(mission.bonuses.length, record?.stars?.length ?? 0),
      starsTotal: mission.bonuses.length,
      bestScore: record ? record.bestScore : null,
      requires: !entry.open && entry.requires ? missionRef(entry.requires, locale) : null,
      unlocks: next ? missionRef(next.id, locale) : null,
      problem: localizeProblem(getProblem(entry.id)!, locale),
    };
  });
}

export function boardSummary(stations: readonly StationView[]): { sealed: number; total: number; stars: number; starsTotal: number } {
  return {
    sealed: stations.filter((s) => s.sealed).length,
    total: stations.length,
    stars: stations.reduce((n, s) => n + s.starsEarned, 0),
    starsTotal: stations.reduce((n, s) => n + s.starsTotal, 0),
  };
}

/** Real brands that the pre-v2 copy still names; the Archive shows generic terms instead. */
const BRAND_SWAPS: Array<[RegExp, Record<Locale, string>]> = [
  [/\bRedis\s*\/\s*Memcached\b/g, { 'pt-BR': 'cache em memória', en: 'in-memory cache' }],
  [/\bApache Kafka\b/g, { 'pt-BR': 'um log distribuído', en: 'a distributed log' }],
  [/\b(?:Amazon\s+)?DynamoDB\b/g, { 'pt-BR': 'banco chave-valor gerenciado', en: 'managed key-value store' }],
  [/\b(?:Amazon\s+|AWS\s+)?S3\b/g, { 'pt-BR': 'object storage', en: 'object storage' }],
  [/\bRedis\b/g, { 'pt-BR': 'cache', en: 'cache' }],
  [/\bMemcached\b/g, { 'pt-BR': 'cache', en: 'cache' }],
  [/\bKafka\b/g, { 'pt-BR': 'log distribuído', en: 'distributed log' }],
  [/\bPostgres(?:QL)?\b/g, { 'pt-BR': 'banco SQL', en: 'SQL database' }],
  [/\bMySQL\b/g, { 'pt-BR': 'banco SQL', en: 'SQL database' }],
  [/\bCassandra\b/g, { 'pt-BR': 'banco de colunas', en: 'wide-column store' }],
  [/\bMongoDB\b/g, { 'pt-BR': 'banco de documentos', en: 'document store' }],
  [/\bElasticsearch\b/g, { 'pt-BR': 'motor de busca', en: 'search engine' }],
  [/\b(?:Zoo[Kk]eeper|etcd)\b/g, { 'pt-BR': 'serviço de coordenação', en: 'coordination service' }],
  [/\bCloudFront\b/g, { 'pt-BR': 'CDN', en: 'CDN' }],
  [/\bAWS\b/g, { 'pt-BR': 'nuvem', en: 'cloud' }],
];

/** Brand blacklist the Archive must never show (also used by the tests). */
export const ARCHIVE_BRAND_PATTERN =
  /\b(YouTube|Netflix|Uber|TikTok|Instagram|Google|Stripe|Zoom|DoorDash|Ticketmaster|Booking\.com|Yelp|LinkedIn|Twitter|Meta|Amazon|AWS|S3|Redis|Memcached|Kafka|DynamoDB|Postgres|MySQL|Cassandra|MongoDB|Elasticsearch|Pastebin|WhatsApp|iFood)\b/i;

export function scrubBrands(text: string, locale: Locale): string {
  let out = text;
  for (const [re, swap] of BRAND_SWAPS) out = out.replace(re, swap[locale]);
  return out;
}

export interface ArchiveRow {
  id: string;
  difficulty: Difficulty;
  title: string;
  description: string;
  bestScore: number | null;
  bestXp: number;
  sealed: boolean;
}

/** The 23 pre-v2 missions, read-only, with the record each player keeps (score and XP never drop). */
export function archiveRows(state: ProgressState, locale: Locale): ArchiveRow[] {
  return listArchivedProblems().map((problem) => {
    const view = localizeProblem(problem, locale);
    const record = state.quests[problem.id];
    return {
      id: problem.id,
      difficulty: problem.difficulty,
      title: scrubBrands(view.title, locale),
      description: scrubBrands(view.description, locale),
      bestScore: record ? record.bestScore : null,
      bestXp: record?.bestXp ?? 0,
      sealed: record?.bestVerdict === 'PASS',
    };
  });
}

export interface UltimatumGate {
  /** soon: flag off ("Em breve"); locked: F2 not sealed yet; open: F2 sealed. */
  status: 'soon' | 'locked' | 'open';
  requires: MissionRef;
}

/** Ultimato opens with F2 sealed (MISSOES-V2 §3.3); a veteran-open F2 does not count. Off behind the flag. */
export function ultimatumGate(state: ProgressState, enabled: boolean, locale: Locale): UltimatumGate {
  const requires = missionRef('rate-limiter', locale);
  if (!enabled) return { status: 'soon', requires };
  const f2 = missionTrack(state).find((m) => m.id === 'rate-limiter');
  return { status: f2?.sealed ? 'open' : 'locked', requires };
}
