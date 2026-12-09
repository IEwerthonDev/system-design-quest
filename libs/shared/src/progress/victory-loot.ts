import type { ComponentType } from '../schema/component-types';
import type { Cmp, MetricKey, MissionId } from '../missions/types';
import { bossOf } from '../missions/boss';
import { MISSION_RUNES, unlockedRunes } from '../missions/rune-unlocks';
import { isV2MissionId } from '../problems/archive';
import { isQuestSealed } from './seal';
import { levelOf, type TitleKey } from './xp';
import { submissionXp, type SubmissionXp } from './submission-xp';
import { ACHIEVEMENT_IDS, missionTrack, type AchievementId, type ProgressState } from './progress';

export type VictoryLoot =
  | { kind: 'seal'; missionId: MissionId; first: boolean }
  | { kind: 'boss'; bossId: string; missionId: MissionId }
  | { kind: 'record'; score: number; previous: number }
  | { kind: 'gauge'; metric: MetricKey; value: number; target: number; cmp: Cmp }
  | { kind: 'xp'; amount: number; parts: SubmissionXp['parts'] }
  | { kind: 'level'; level: number; title: TitleKey }
  | { kind: 'achievement'; id: AchievementId }
  | { kind: 'mission'; missionId: MissionId }
  | { kind: 'runes'; missionId: MissionId; runes: readonly ComponentType[] };

export type VictoryLootKind = VictoryLoot['kind'];

export interface VictoryStar {
  id: string;
  done: boolean;
  /** Earned on this submission: it was not in the record before. */
  fresh: boolean;
}

export interface VictorySpoils {
  missionId: MissionId;
  score: number;
  stars: VictoryStar[];
  loot: VictoryLoot[];
}

export interface VictoryGauge {
  metric: MetricKey;
  value: number | null;
  target: number;
  cmp: Cmp;
  ok: boolean;
}

export interface VictoryInput {
  missionId: string;
  score: number;
  /** The submission met the seal rule (`isSealed`). */
  sealed: boolean;
  /** Progress right before this submission was recorded, and right after (stars included). */
  before: ProgressState;
  after: ProgressState;
  stars: readonly { id: string; done: boolean }[];
  /** Objective gauges measured on the submitted drawing. */
  gauges: readonly VictoryGauge[];
  /** Boss beaten in this sitting, if any; only counts when it is this mission's boss. */
  bossSlain?: string | null;
}

/**
 * What a sealed mission hands out on the victory screen, in reveal order: the seal, the boss trophy, a new best
 * score, the objective gauges it beat, XP, level, achievements and, last, the next mission and the runes it opens.
 * Everything is read from what the progress already records; null when the submission did not seal a track mission.
 */
export function victorySpoils(input: VictoryInput): VictorySpoils | null {
  const { missionId, before, after } = input;
  if (!input.sealed || !isV2MissionId(missionId)) return null;
  const prev = before.quests[missionId];
  const earnedBefore = new Set(prev?.stars ?? []);
  const stars = input.stars.map((s) => ({ id: s.id, done: s.done, fresh: s.done && !earnedBefore.has(s.id) }));

  const loot: VictoryLoot[] = [{ kind: 'seal', missionId, first: !isQuestSealed(prev) }];
  const boss = bossOf(missionId);
  if (boss && input.bossSlain === boss.id) loot.push({ kind: 'boss', bossId: boss.id, missionId });
  if (prev && prev.bestScore > 0 && input.score > prev.bestScore) loot.push({ kind: 'record', score: input.score, previous: prev.bestScore });
  for (const g of input.gauges) if (g.ok && g.value != null) loot.push({ kind: 'gauge', metric: g.metric, value: g.value, target: g.target, cmp: g.cmp });

  const xp = submissionXp(before, after);
  if (xp.total > 0) loot.push({ kind: 'xp', amount: xp.total, parts: xp.parts });
  const level = levelOf(xp.totalAfter);
  if (level.level > levelOf(xp.totalBefore).level) loot.push({ kind: 'level', level: level.level, title: level.title });
  for (const id of ACHIEVEMENT_IDS) if (after.achievements[id] && !before.achievements[id]) loot.push({ kind: 'achievement', id });

  const wasOpen = new Set(missionTrack(before).filter((m) => m.open).map((m) => m.id));
  const sealedBefore = (id: MissionId): boolean => isQuestSealed(before.quests[id]);
  for (const m of missionTrack(after)) {
    if (!m.open || wasOpen.has(m.id)) continue;
    loot.push({ kind: 'mission', missionId: m.id });
    const known = unlockedRunes(missionId, sealedBefore) ?? new Set<ComponentType>();
    const runes = MISSION_RUNES[m.id].filter((r) => !known.has(r));
    if (runes.length > 0) loot.push({ kind: 'runes', missionId: m.id, runes });
  }

  return { missionId, score: input.score, stars, loot };
}
