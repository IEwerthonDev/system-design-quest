import { componentDisplayName, describePrereq, getBoon, roundRps, type BoonCard, type BoonDef, type ComponentType } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { uiIcon } from '../theme/runes';
import { boonIcon } from './rogue-glyphs';
import { button, el, mountInterlude } from './rogue-interlude';
import { offerCard, wireOffer } from './rogue-offer';
import { boonLabel, boonText, fmtInt, loc, verdictShort } from './rogue-format';
import type { RogueScreen, RogueScreenContext } from './rogue-screens';

/** "2 ondas", "na hora", "a corrida inteira", "1 uso, até 2 ondas" (bencao.html). */
export function boonDurationText(def: BoonDef): string {
  const d = def.duration;
  if (d.kind === 'instant') return t('rogueScreen.boon.instant');
  if (d.kind === 'run') return t('rogueScreen.boon.run');
  if (d.kind === 'nextOffer') return t('rogueScreen.boon.nextOffer');
  const waves = d.n === 1 ? t('rogueScreen.boon.waves1') : tReplace('rogueScreen.boon.waves', { n: d.n });
  return def.charges ? tReplace('rogueScreen.boon.charges', { n: def.charges, waves }) : waves;
}

function coveredWaves(def: BoonDef, round: number, last: number): number[] {
  const d = def.duration;
  if (d.kind === 'waves') return Array.from({ length: d.n }, (_, i) => round + 1 + i).filter((n) => n <= last);
  if (d.kind === 'run') return Array.from({ length: last - round }, (_, i) => round + 1 + i);
  return [];
}

function waveCells(def: BoonDef, round: number, last: number): HTMLElement | null {
  const covered = coveredWaves(def, round, last);
  if (covered.length === 0) return null;
  const box = el('span', 'sdq-rc__waves');
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', tReplace('rogueScreen.boon.durationAria', { list: covered.join(', ') }));
  for (let n = round + 1; n <= last; n++) box.append(el('i', covered.includes(n) ? 'on' : undefined, String(n)));
  return box;
}

function impactBox(card: BoonCard, def: BoonDef, id: string): HTMLElement {
  const box = el('div', 'sdq-rc__impact');
  box.id = id;
  const p = card.preview;
  if (p) {
    box.dataset.state = p.after.outcome === 'clean' ? 'ok' : 'hot';
    const head = el('b');
    const was = el('span', 'was', verdictShort(p.before.outcome, p.before.damage));
    was.style.gridColumn = 'auto';
    head.append(was, document.createTextNode(' → '), document.createTextNode(verdictShort(p.after.outcome, p.after.damage)));
    head.setAttribute('aria-label', tReplace('rogueScreen.boon.change', { before: verdictShort(p.before.outcome, p.before.damage), after: verdictShort(p.after.outcome, p.after.damage) }));
    box.append(uiIcon(p.after.outcome === 'clean' ? 'check' : 'flame'), head);
    const label = p.before.hottest?.label ?? p.after.hottest?.label;
    if (label && p.before.peakPct !== p.after.peakPct) {
      box.append(el('span', undefined, tReplace('rogueScreen.boon.peak', { label, before: fmtInt(p.before.peakPct), after: fmtInt(p.after.peakPct) })));
    }
    if (p.before.p99BreachS !== p.after.p99BreachS) {
      box.append(el('span', undefined, tReplace('rogueScreen.boon.p99', { before: fmtInt(p.before.p99BreachS), after: fmtInt(p.after.p99BreachS) })));
    }
    return box;
  }
  box.dataset.state = 'info';
  const text =
    def.useful === 'rune'
      ? tReplace('rogueScreen.boon.useful.rune', { name: card.target ? componentDisplayName(card.target as ComponentType) : '' })
      : t(`rogueScreen.boon.useful.${def.useful}`);
  box.append(uiIcon('eye'), el('b', undefined, text));
  return box;
}

function boonCardEl(card: BoonCard, i: number, round: number, last: number): HTMLElement {
  const def = getBoon(card.boonId)!;
  const id = `rogue-boon-${i}`;
  const en = loc() === 'en';

  const dur = el('div', 'sdq-rc__row');
  dur.id = `${id}-dur`;
  dur.setAttribute('data-testid', `${id}-duration`);
  dur.append(el('span', undefined, boonDurationText(def)));
  const cells = waveCells(def, round, last);
  if (cells) dur.append(cells);
  if (card.targetLabel && def.useful !== 'rune') dur.append(el('span', 'sdq-rc__target', tReplace('rogueScreen.card.target', { label: card.targetLabel })));

  const impact = impactBox(card, def, `${id}-impact`);
  const meta = [t(`rogueScreen.boonFamily.${def.family}`)];
  if (card.intensity < 100) meta.push(tReplace('rogueScreen.boon.intensity', { n: card.intensity }));
  return offerCard({
    kind: 'boon',
    index: i,
    testId: id,
    id: card.boonId,
    rarity: def.rarity,
    sigil: boonIcon(card.boonId),
    name: boonLabel(card.boonId),
    meta: meta.join(' · '),
    row: dur,
    hits: def.hits,
    effect: boonText(card.boonId),
    impact,
    real: en ? def.lessonEn : def.lessonPt,
    facts: 'always' in def.prereq ? [] : [[t('rogueScreen.boon.why'), describePrereq(def.prereq, en ? 'en' : 'pt')]],
    describedBy: [impact.id, dur.id],
  });
}

/** Bênção (T29, RG-15.6): up to 3 boon cards over the canvas as a radiogroup, "Seguir sem bênção" always in reach outside the cards. */
export function rogueBlessingScreen(host: HTMLElement, ctx: RogueScreenContext): RogueScreen {
  const c = ctx.controller;
  const state = c.state();
  const rules = c.rules;
  const offer = state.boonOffer!;
  const next = state.round + 1;
  const base = offer.cards.find((card) => card.preview)?.preview?.before ?? null;
  const baseVerdict = base ? verdictShort(base.outcome, base.damage) : null;
  const ui = mountInterlude(host, {
    testId: 'rogue-blessing',
    kind: 'blessing',
    state,
    rules,
    title: t('rogue.blessing.title'),
    lead: tReplace('rogueScreen.boon.lead', { next, n: state.round, rps: fmtInt(roundRps(next, rules)) }),
    sublead: baseVerdict ? tReplace('rogueScreen.boon.leadBase', { next, verdict: baseVerdict }) : undefined,
    groupLabel: tReplace('rogueScreen.boon.group', { n: offer.cards.length }),
  });
  ui.group.dataset.count = String(offer.cards.length);
  const cards = offer.cards.map((card, i) => boonCardEl(card, i, state.round, rules.rounds));
  ui.group.append(...cards);
  ui.note.textContent = t('rogueScreen.boon.filtered');

  let selected = -1;
  const primary = ui.primary;
  primary.setAttribute('data-testid', 'rogue-blessing-accept');
  const paint = (): void => {
    primary.disabled = selected < 0;
    primary.textContent = selected < 0 ? t('rogueScreen.boon.pick') : tReplace('rogueScreen.boon.accept', { name: boonLabel(offer.cards[selected]!.boonId) });
  };
  const offerUi = wireOffer(ui, cards, {
    kind: 'boon',
    ids: offer.cards.map((card) => card.boonId),
    rarities: offer.cards.map((card) => getBoon(card.boonId)!.rarity),
    onPick: (i) => {
      selected = i;
      paint();
    },
    onConfirm: (i) => c.bless(i),
    reducedMotion: ctx.reducedMotion,
  });
  primary.addEventListener('click', () => offerUi.confirm());
  paint();

  const points = rules.boons.skipPointsPerRound * state.round;
  const skip = button(t('rogueScreen.boon.skip'), 'rogue-blessing-skip');
  skip.addEventListener('click', () => offerUi.decline(() => c.bless(null)));
  const note = el('p');
  note.id = 'rogue-blessing-skip-note';
  const [a, b] = t('rogueScreen.boon.skipNote').split('{n}');
  note.append(document.createTextNode(a ?? ''), el('b', undefined, `+${fmtInt(points)}`), document.createTextNode(b ?? ''));
  skip.setAttribute('aria-describedby', note.id);
  ui.exit.append(skip, note);
  if (baseVerdict) ui.risk.textContent = tReplace('rogueScreen.boon.risk', { next, verdict: baseVerdict });
  return {
    destroy: () => {
      offerUi.destroy();
      ui.destroy();
    },
  };
}
