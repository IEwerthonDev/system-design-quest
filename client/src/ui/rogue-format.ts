import { counterRunes } from '../runes/links';
import { readLinks } from '../runes/read-links';
import {
  componentDisplayName,
  formatUsd,
  getBoon,
  getCurse,
  getRelic,
  type ActiveBoon,
  type BoonId,
  type CurseId,
  type RelicId,
  type Reward,
  type Tier,
} from '@sdq/shared';
import { getLocale, type Locale } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';

export const loc = (): Locale => getLocale();

export function fmtInt(n: number): string {
  return new Intl.NumberFormat(loc() === 'en' ? 'en-US' : 'pt-BR').format(Math.round(n));
}

export function fmtDec(n: number, digits = 1): string {
  return new Intl.NumberFormat(loc() === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(n);
}

export function usd(n: number): string {
  return formatUsd(n, loc());
}

export function tierText(tier: Tier | number): string {
  return t(`rogue.tier.${tier}`);
}

export function curseLabel(id: CurseId): string {
  const def = getCurse(id);
  if (!def) return id;
  return loc() === 'en' ? def.nameEn : def.namePt;
}

export function curseCounter(id: CurseId): string {
  const def = getCurse(id);
  if (!def) return '';
  return loc() === 'en' ? def.counterEn : def.counterPt;
}

export function curseEffect(id: CurseId): string {
  const def = getCurse(id);
  if (!def) return '';
  return loc() === 'en' ? def.effectEn : def.effectPt;
}

export function relicLabel(id: RelicId): string {
  const def = getRelic(id);
  if (!def) return id;
  return loc() === 'en' ? def.nameEn : def.namePt;
}

export function boonLabel(id: BoonId): string {
  const def = getBoon(id);
  if (!def) return id;
  return loc() === 'en' ? def.nameEn : def.namePt;
}

export function boonText(id: BoonId): string {
  const def = getBoon(id);
  if (!def) return '';
  return loc() === 'en' ? def.textEn : def.textPt;
}

/** What is left of an active boon: "até a onda 7", "corrida" or "1 uso". */
export function boonLeft(boon: ActiveBoon): string {
  if (boon.charges != null) return boon.charges === 1 ? t('rogue.boon.use1') : tReplace('rogue.boon.uses', { n: boon.charges });
  if (boon.until == null) return t('rogue.boon.run');
  return tReplace('rogue.boon.until', { n: boon.until });
}

export function rewardText(reward: Reward): string {
  switch (reward.kind) {
    case 'treasure':
      return tReplace('rogue.reward.treasure', { usd: usd(reward.usd) });
    case 'rune':
      return tReplace('rogue.reward.rune', { name: componentDisplayName(reward.type) });
    case 'relic':
      return tReplace('rogue.reward.relic', { name: relicLabel(reward.relicId) });
    case 'restore':
      return tReplace('rogue.reward.restore', { n: reward.amount });
  }
}

export function outcomeWord(outcome: 'clean' | 'wounded'): string {
  return t(outcome === 'clean' ? 'rogue.outcome.clean' : 'rogue.outcome.wounded');
}

/** "Limpa" or "Ferida, −15" (cards and previews). */
export function verdictShort(outcome: 'clean' | 'wounded', damage: number): string {
  return outcome === 'clean' ? outcomeWord('clean') : `${outcomeWord('wounded')}, −${damage}`;
}

/** The counter text plus "Leia sobre X" links to the runes it names (AD-100). */
export function curseCounterNode(id: CurseId): Node {
  const frag = document.createDocumentFragment();
  frag.append(document.createTextNode(curseCounter(id)));
  const links = readLinks(counterRunes(id), `curse-runes-${id}`);
  if (links) frag.append(links);
  return frag;
}
