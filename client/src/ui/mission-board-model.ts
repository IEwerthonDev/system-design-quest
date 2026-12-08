import {
  getMission,
  getProblem,
  localizeProblem,
  missionTrack,
  nextMission,
  STARS_PER_MISSION,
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
      current: entry.id === current,
      starsEarned: Math.min(STARS_PER_MISSION, record?.stars?.length ?? 0),
      starsTotal: STARS_PER_MISSION,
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
