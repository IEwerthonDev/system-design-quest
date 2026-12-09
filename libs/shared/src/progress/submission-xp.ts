import { isV2MissionId, V2_MISSION_DIFFICULTY } from '../problems/archive';
import { DIAGNOSIS_XP, ESTIMATE_XP, FOLLOW_UP_XP, FOLLOW_UPS_PER_MISSION, STAR_XP, STARS_PER_MISSION } from './xp';
import { ACHIEVEMENT_IDS, ACHIEVEMENT_XP, totalXp, type AchievementId, type ProgressState, type QuestRecord } from './progress';

export type SubmissionXpPart = 'mission' | 'stars' | 'followUps' | 'estimate' | 'achievements' | 'other';

export const SUBMISSION_XP_PARTS: readonly SubmissionXpPart[] = ['mission', 'stars', 'followUps', 'estimate', 'achievements', 'other'];

export interface SubmissionXp {
  /** XP added between the two snapshots: `totalXp(after) − totalXp(before)`. */
  total: number;
  /** The same total split by where it came from; the parts always add up to `total`. */
  parts: Record<SubmissionXpPart, number>;
  totalBefore: number;
  totalAfter: number;
  /** Achievements unlocked between the two snapshots, in catalog order. */
  achievements: AchievementId[];
}

function questParts(q: QuestRecord | undefined): { mission: number; stars: number; followUps: number; estimate: number } {
  if (!q) return { mission: 0, stars: 0, followUps: 0, estimate: 0 };
  if (!isV2MissionId(q.problemId)) return { mission: q.bestXp, stars: 0, followUps: 0, estimate: 0 };
  const d = V2_MISSION_DIFFICULTY[q.problemId];
  return {
    mission: q.bestXp,
    stars: Math.min(q.stars?.length ?? 0, STARS_PER_MISSION) * STAR_XP[d],
    followUps: Math.min(q.followUps?.length ?? 0, FOLLOW_UPS_PER_MISSION) * FOLLOW_UP_XP[d],
    estimate: q.estimateOk ? ESTIMATE_XP : 0,
  };
}

function otherXp(s: ProgressState): number {
  let total = (s.diagnosis?.length ?? 0) * DIAGNOSIS_XP;
  for (const i of Object.values(s.incidents)) total += i.xp;
  for (const r of Object.values(s.rogue ?? {})) total += r.bestXp;
  return total;
}

/**
 * XP one submission earned, read from the progress right before it was recorded and right after everything it
 * records (judged, stars, follow-ups, achievements). The verdict box and the victory screen both show this.
 */
export function submissionXp(before: ProgressState, after: ProgressState): SubmissionXp {
  const parts: Record<SubmissionXpPart, number> = { mission: 0, stars: 0, followUps: 0, estimate: 0, achievements: 0, other: 0 };
  const ids = new Set([...Object.keys(before.quests), ...Object.keys(after.quests)]);
  for (const id of ids) {
    const a = questParts(after.quests[id]);
    const b = questParts(before.quests[id]);
    parts.mission += a.mission - b.mission;
    parts.stars += a.stars - b.stars;
    parts.followUps += a.followUps - b.followUps;
    parts.estimate += a.estimate - b.estimate;
  }
  const achievements = ACHIEVEMENT_IDS.filter((id) => after.achievements[id] && !before.achievements[id]);
  for (const id of ACHIEVEMENT_IDS) {
    const had = Boolean(before.achievements[id]);
    const has = Boolean(after.achievements[id]);
    if (has !== had) parts.achievements += (has ? 1 : -1) * (ACHIEVEMENT_XP[id] ?? 0);
  }
  parts.other = otherXp(after) - otherXp(before);
  const totalBefore = totalXp(before);
  const totalAfter = totalXp(after);
  return { total: totalAfter - totalBefore, parts, totalBefore, totalAfter, achievements };
}
