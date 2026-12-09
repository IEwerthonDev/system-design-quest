import { bossOf, componentDisplayName, formatMetric, getMission, missionNumber, type Cmp, type Locale, type VictoryLoot } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { gaugeLabel } from '../ui/mission-panel';
import { achievementName, xpPartsText } from '../ui/xp-box';
import type { FxRarity } from '../vfx/fx-events';

export interface LootView {
  /** Stable id of the item on the list (`data-victory-item`), also the effect anchor. */
  id: string;
  title: string;
  detail: string;
  rarity: FxRarity;
}

const CMP: Record<Cmp, string> = { lt: '<', lte: '≤', gt: '>', gte: '≥', eq: '=' };

const missionName = (id: string, loc: Locale): string => getMission(id)?.kind[loc] ?? id;

const fmt = (n: number, loc: Locale): string => new Intl.NumberFormat(loc === 'en' ? 'en-US' : 'pt-BR').format(n);

/** Words and rarity of one piece of loot; rarity drives colour, sparks and the chime. */
export function lootView(item: VictoryLoot, index: number, loc: Locale): LootView {
  const id = `${index}-${item.kind}`;
  switch (item.kind) {
    case 'seal':
      return {
        id,
        title: tReplace('victory.loot.seal', { name: missionName(item.missionId, loc) }, loc),
        detail: t(item.first ? 'victory.loot.seal.first' : 'victory.loot.seal.again', loc),
        rarity: item.first ? 'unique' : 'rare',
      };
    case 'boss':
      return {
        id,
        title: tReplace('victory.loot.boss', { name: bossOf(item.missionId)?.name[loc] ?? item.bossId }, loc),
        detail: t('victory.loot.boss.detail', loc),
        rarity: 'unique',
      };
    case 'record':
      return { id, title: tReplace('victory.loot.record', { score: item.score }, loc), detail: tReplace('victory.loot.record.detail', { previous: item.previous }, loc), rarity: 'rare' };
    case 'gauge':
      return {
        id,
        title: tReplace('victory.loot.gauge', { label: gaugeLabel(item.metric), value: formatMetric(item.metric, item.value, loc) }, loc),
        detail: tReplace('victory.loot.gauge.detail', { cmp: CMP[item.cmp], target: formatMetric(item.metric, item.target, loc) }, loc),
        rarity: 'magic',
      };
    case 'xp':
      return { id, title: tReplace('victory.loot.xp', { n: fmt(item.amount, loc) }, loc), detail: xpPartsText(item.parts, loc), rarity: 'magic' };
    case 'level':
      return { id, title: tReplace('victory.loot.level', { n: item.level, title: t(`level.title.${item.title}`, loc) }, loc), detail: t('victory.loot.level.detail', loc), rarity: 'rare' };
    case 'achievement':
      return { id, title: tReplace('victory.loot.achievement', { name: achievementName(item.id) }, loc), detail: t(`ach.${item.id}.desc`, loc), rarity: 'rare' };
    case 'mission':
      return {
        id,
        title: tReplace('victory.loot.mission', { name: missionName(item.missionId, loc) }, loc),
        detail: tReplace('victory.loot.mission.detail', { n: missionNumber(item.missionId) }, loc),
        rarity: 'rare',
      };
    case 'runes':
      return {
        id,
        title: tReplace('victory.loot.runes', { n: item.runes.length }, loc),
        detail: tReplace('victory.loot.runes.detail', { names: item.runes.map((r) => componentDisplayName(r)).join(', '), mission: missionNumber(item.missionId) }, loc),
        rarity: 'unique',
      };
  }
}
