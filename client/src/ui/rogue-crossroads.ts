import { componentDisplayName, describePrereq, getCurse, roundRps, type OfferCard, type Reward } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { runeIcon, uiIcon } from '../theme/runes';
import { curseIcon } from './rogue-glyphs';
import { button, el, mountInterlude } from './rogue-interlude';
import { offerCard, wireOffer } from './rogue-offer';
import { curseCounterNode, curseEffect, curseLabel, fmtDec, fmtInt, loc, rewardText, tierText } from './rogue-format';
import type { RogueScreen, RogueScreenContext } from './rogue-screens';

function rewardIcon(reward: Reward): SVGSVGElement {
  switch (reward.kind) {
    case 'treasure':
      return uiIcon('coin');
    case 'rune':
      return runeIcon(reward.type);
    case 'relic':
      return uiIcon('crown');
    case 'restore':
      return uiIcon('sage');
  }
}

function timingText(card: OfferCard): string {
  const def = getCurse(card.curseId)!;
  if (def.timing === 'strike') return tReplace('rogueScreen.card.strike', { s: def.strikeSeconds?.[card.tier - 1] ?? 20 });
  if (def.timing === 'progressive') return t('rogueScreen.card.progressive');
  return t('rogueScreen.card.persistent');
}

function pips(n: number): HTMLElement {
  const box = el('span', 'sdq-rc__pips');
  box.setAttribute('aria-hidden', 'true');
  for (let i = 1; i <= 5; i++) box.append(el('i', i <= n ? 'on' : undefined));
  return box;
}

function curseCard(card: OfferCard, i: number, ctx: { activeTier: number | null; astrolabe: boolean }): HTMLElement {
  const def = getCurse(card.curseId)!;
  const id = `rogue-card-${i}`;
  const en = loc() === 'en';
  const tier = ctx.activeTier ? tReplace('rogueScreen.card.tierUp', { tier: tierText(card.tier) }) : tReplace('rogueScreen.card.tier', { tier: tierText(card.tier) });

  const danger = el('div', 'sdq-rc__row');
  danger.setAttribute('data-testid', `${id}-danger`);
  danger.append(uiIcon('flame', 'sdq-ri-rar__icon'), el('span', undefined, tReplace('rogueScreen.card.danger', { n: def.danger })), pips(def.danger));
  if (card.targetLabel) danger.append(el('span', 'sdq-rc__target', tReplace('rogueScreen.card.target', { label: card.targetLabel })));

  const p = card.preview;
  const impact = el('div', 'sdq-rc__impact');
  impact.id = `${id}-impact`;
  impact.dataset.state = p.outcome === 'clean' ? 'ok' : 'hot';
  const lines: string[] = [];
  if (p.hottest) {
    lines.push(
      p.outcome === 'clean'
        ? tReplace('rogueScreen.card.cleanDetail', { label: p.hottest.label, pct: fmtInt(p.hottest.pct) })
        : tReplace('rogueScreen.card.woundedDetail', { label: p.hottest.label, pct: fmtInt(p.hottest.pct), avail: fmtDec(p.availabilityMin, 1) }),
    );
  }
  if (ctx.astrolabe) lines.push(tReplace('rogueScreen.card.astrolabe', { avail: fmtDec(p.availabilityMin, 2), p99: fmtInt(p.p99Max) }));
  impact.append(
    uiIcon(p.outcome === 'clean' ? 'check' : 'flame'),
    el('b', undefined, p.outcome === 'clean' ? t('rogueScreen.card.clean') : tReplace('rogueScreen.card.wounded', { n: p.damage })),
    ...lines.map((line) => el('span', undefined, line)),
  );

  const reward = el('div', 'sdq-rc__foot');
  reward.id = `${id}-reward`;
  reward.append(rewardIcon(card.reward), el('span', 'sdq-rc__foot-k', t('rogueScreen.card.reward')), el('b', undefined, rewardText(card.reward)));
  if (card.reward.kind === 'rune') reward.title = componentDisplayName(card.reward.type);

  const why = ctx.activeTier ? tReplace('rogueScreen.card.whyActive', { name: curseLabel(card.curseId), tier: tierText(ctx.activeTier) }) : describePrereq(def.prereq.anchor, en ? 'en' : 'pt');
  return offerCard({
    kind: 'curse',
    index: i,
    testId: id,
    id: card.curseId,
    rarity: def.rarity,
    sigil: curseIcon(def.family),
    name: curseLabel(card.curseId),
    meta: `${t(`rogueScreen.family.${def.family}`)} · ${tier} · ${timingText(card)}`,
    row: danger,
    hits: def.hits,
    effect: curseEffect(card.curseId),
    impact,
    real: en ? def.realEn : def.realPt,
    facts: [[t('rogueScreen.card.counter'), curseCounterNode(card.curseId)], [t('rogueScreen.card.why'), why]],
    foot: reward,
    describedBy: [impact.id, reward.id],
  });
}

/** Encruzilhada (T19, RG-12): 3 curse cards over the canvas as a radiogroup, cash-out always in reach outside the cards. */
export function rogueCrossroadsScreen(host: HTMLElement, ctx: RogueScreenContext): RogueScreen {
  const c = ctx.controller;
  const state = c.state();
  const rules = c.rules;
  const offer = state.offer!;
  const next = state.round + 1;
  const ui = mountInterlude(host, {
    testId: 'rogue-crossroads',
    kind: 'crossroads',
    state,
    rules,
    title: t('rogue.crossroads.title'),
    lead: tReplace('rogueScreen.cross.lead', { next, n: state.round, nodes: state.lastGraph?.nodes.length ?? 0, rps: fmtInt(roundRps(next, rules)) }),
    sublead: t('rogueScreen.cross.oath'),
    groupLabel: tReplace('rogueScreen.cross.group', { n: offer.cards.length }),
  });
  ui.group.dataset.count = String(offer.cards.length);
  const astrolabe = state.relics.some((r) => r.relicId === 'astrolabe');
  const cards = offer.cards.map((card, i) => curseCard(card, i, { activeTier: state.curses.find((a) => a.curseId === card.curseId)?.tier ?? null, astrolabe }));
  ui.group.append(...cards);

  let selected = -1;
  const primary = ui.primary;
  primary.setAttribute('data-testid', 'rogue-crossroads-choose');
  const paint = (): void => {
    primary.disabled = selected < 0;
    primary.textContent = selected < 0 ? t('rogueScreen.cross.pick') : tReplace('rogueScreen.cross.choose', { name: curseLabel(offer.cards[selected]!.curseId) });
  };
  const offerUi = wireOffer(ui, cards, {
    kind: 'curse',
    ids: offer.cards.map((card) => card.curseId),
    rarities: offer.cards.map((card) => getCurse(card.curseId)!.rarity),
    onPick: (i) => {
      selected = i;
      paint();
    },
    onConfirm: (i) => c.choose(i),
    reducedMotion: ctx.reducedMotion,
  });
  primary.addEventListener('click', () => offerUi.confirm());
  paint();

  const cash = button(t('rogueScreen.cross.cashout'), 'rogue-crossroads-cashout');
  cash.addEventListener('click', () => offerUi.decline(() => c.cashout()));
  const cashNote = el('p');
  const [before, after] = t('rogueScreen.cross.cashoutNote').split('{n}');
  cashNote.append(document.createTextNode(before ?? ''), el('b', undefined, fmtInt(state.spoils)), document.createTextNode(after ?? ''));
  cash.setAttribute('aria-describedby', 'rogue-crossroads-cash-note');
  cashNote.id = 'rogue-crossroads-cash-note';
  ui.exit.append(cash, cashNote);
  if (state.relics.some((r) => r.relicId === 'fate_die') && state.rerollsUsedThisCycle < 1) {
    const reroll = button(t('rogueScreen.cross.reroll'), 'rogue-crossroads-reroll');
    reroll.title = t('rogueScreen.cross.rerollNote');
    reroll.addEventListener('click', () => c.reroll());
    ui.exit.insertBefore(reroll, cashNote);
  }
  const brokenPct = Math.round((rules.score.brokenNum / rules.score.brokenDen) * 100);
  const brokenPts = Math.floor((state.spoils * rules.score.brokenNum) / rules.score.brokenDen);
  const [r1, r2] = tReplace('rogueScreen.cross.risk', { pct: brokenPct }).split('{n}');
  ui.risk.append(document.createTextNode(r1 ?? ''), el('b', undefined, fmtInt(brokenPts)), document.createTextNode(r2 ?? ''));
  return {
    destroy: () => {
      offerUi.destroy();
      ui.destroy();
    },
  };
}
