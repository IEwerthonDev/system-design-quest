import { BOONS, CURSES, describePrereq, RELICS, type ArchitectureGraph, type BoonFamily, type CurseFamily, type RunState, type Ruleset } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { codexStatus, type CodexState, type CodexStatus, type CodexWhy } from '../rogue/rogue-codex-state';
import { uiIcon } from '../theme/runes';
import { MQ } from './breakpoints';
import { boonDurationText } from './rogue-boon';
import { boonIcon, boonMark, curseIcon, rarityIcon } from './rogue-glyphs';
import { boonLabel, boonLeft, boonText, curseCounterNode, curseEffect, curseLabel, loc, relicLabel, tierText } from './rogue-format';
import { rarityWord } from './rogue-interlude';

/** Códex tab (T20, RG-07, design §13.12): every curse, relic and Bênção with its state on the current drawing. */
export interface RogueCodex {
  root: HTMLElement;
  /** Recomputes the states (the session calls it after the forecast debounce and on every run change). */
  update(state: RunState, graph: ArchitectureGraph): void;
  destroy(): void;
}

type FamilyFilter = 'all' | `curse:${CurseFamily}` | `boon:${BoonFamily}`;
type StateFilter = 'all' | CodexState;

const CURSE_FAMILIES: CurseFamily[] = ['compute', 'data', 'cache_edge', 'network', 'messaging', 'business'];
const BOON_FAMILIES: BoonFamily[] = ['capacity', 'data', 'traffic', 'incident', 'team', 'vision', 'economy'];

function injectStyles(): void {
  if (document.getElementById('sdq-rogue-codex-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-rogue-codex-styles';
  style.textContent = `
    .sdq-codex { display: grid; gap: 14px; align-content: start; color: var(--g-bone); font: 15px/1.45 var(--g-font-body); }
    .sdq-codex h2, .sdq-codex h3, .sdq-codex p, .sdq-codex ul, .sdq-codex dl, .sdq-codex dd { margin: 0; }
    .sdq-codex h2 { font: 700 16px/1.25 var(--g-font-body); }
    .sdq-codex__lead { font-size: 14px; color: var(--g-ash); }
    .sdq-codex__filters { display: grid; gap: 10px; padding: 10px 12px; background: var(--g-stone); border-radius: var(--g-r-panel); border: 0; }
    .sdq-codex__filters legend { padding: 0; font-size: 13px; color: var(--g-dust); }
    .sdq-codex__field { display: grid; gap: 4px; font-size: 13px; color: var(--g-dust); }
    .sdq-codex__field select { min-height: 44px; padding: 0 10px; border-radius: var(--g-r-ctl); border: 1px solid var(--g-line-rune); background: var(--g-crypt); color: var(--g-bone); font: 500 15px var(--g-font-body); }
    .sdq-codex__field select:focus-visible { outline: 2px solid transparent; box-shadow: var(--g-focus); }
    .sdq-codex__states { display: flex; flex-wrap: wrap; gap: 6px; }
    .sdq-codex__state { min-height: 44px; padding: 0 12px; border-radius: var(--g-r-ctl); border: 1px solid var(--g-line-iron); background: var(--g-crypt); color: var(--g-ash); font: 600 14px var(--g-font-body); cursor: pointer; }
    .sdq-codex__state[aria-pressed="true"] { border-color: var(--g-arcane); color: var(--g-bone); background: color-mix(in srgb, var(--g-arcane-night) 60%, var(--g-crypt)); }
    .sdq-codex__state:focus-visible { outline: 2px solid transparent; box-shadow: var(--g-focus); }
    .sdq-codex__count { font-size: 13px; color: var(--g-dust); }
    .sdq-codex__section { display: grid; gap: 8px; }
    .sdq-codex__section h3 { display: flex; align-items: center; gap: 8px; font: 700 15px/1.2 var(--g-font-body); }
    .sdq-codex__section h3 svg { width: 18px; height: 18px; color: var(--g-ash); }
    .sdq-codex__list { list-style: none; padding: 0; display: grid; gap: 8px; }
    .sdq-codex__item { --rc: var(--g-normal); display: grid; gap: 4px; padding: 10px 12px; background: var(--g-stone); border-radius: var(--g-r-panel); border: 1px solid transparent; }
    .sdq-codex__item[data-rarity="magic"] { --rc: var(--g-magic); }
    .sdq-codex__item[data-rarity="rare"] { --rc: var(--g-rare); }
    .sdq-codex__item[data-rarity="unique"], .sdq-codex__item[data-rarity="legendary"] { --rc: var(--g-unique); }
    .sdq-codex__item[data-state="active"] { border-color: var(--g-arcane); }
    .sdq-codex__item[data-state="locked"] .sdq-codex__name { color: var(--g-ash); }
    .sdq-codex__top { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .sdq-codex__top > svg { width: 20px; height: 20px; flex: none; color: var(--rc); }
    .sdq-codex__name { font-weight: 700; font-size: 15px; color: var(--rc); min-width: 0; }
    .sdq-codex__meta { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; font-size: 13px; color: var(--g-dust); }
    .sdq-codex__meta svg { width: 13px; height: 13px; color: var(--rc); }
    .sdq-codex__badge { display: inline-flex; align-items: center; gap: 4px; justify-self: start; padding: 1px 8px; border-radius: var(--g-r-badge, 4px); font: 600 13px var(--g-font-body); border: 1px solid var(--g-line-iron); color: var(--g-ash); }
    .sdq-codex__badge svg { width: 14px; height: 14px; flex: none; }
    .sdq-codex__badge[data-state="can"] { color: var(--g-ok); border-color: color-mix(in srgb, var(--g-ok) 50%, transparent); }
    .sdq-codex__badge[data-state="active"] { color: var(--g-bone); border-color: var(--g-arcane); background: color-mix(in srgb, var(--g-arcane-night) 60%, transparent); }
    .sdq-codex__facts { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 10px; font-size: 13px; line-height: 1.35; }
    .sdq-codex__facts dt { color: var(--g-dust); }
    .sdq-codex__facts dd { color: var(--g-ash); }
    .sdq-codex__empty { font-size: 14px; color: var(--g-ash); }
    @media ${MQ.desktop} {
      html.sdq-rogue-on .sdq-cv-panel__tabrow { gap: 0; }
      html.sdq-rogue-on .sdq-cv-panel__tabrow .sdq-cv-tab { min-width: 44px; justify-content: center; }
      html.sdq-rogue-on .sdq-cv-panel__tabrow:not([data-dense="true"]) .sdq-cv-tab { padding: 0 5px; }
    }
  `;
  document.head.append(style);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function whyText(why: CodexWhy): string {
  switch (why.kind) {
    case 'prereq':
      return why.text;
    case 'round':
      return tReplace('rogueCodex.why.round', { n: why.round });
    case 'maxTier':
      return t('rogueCodex.why.maxTier');
    case 'immune':
      return tReplace('rogueCodex.why.immune', { name: relicLabel(why.relicId) });
  }
}

function lockedText(why: CodexWhy, prereqKey: string): string {
  return why.kind === 'prereq' ? tReplace(prereqKey, { why: why.text }) : tReplace('rogueCodex.badge.lockedRule', { why: whyText(why) });
}

function badge(state: CodexState, text: string): HTMLElement {
  const b = el('span', 'sdq-codex__badge');
  b.dataset.state = state;
  b.setAttribute('data-testid', 'codex-badge');
  b.append(state === 'active' ? uiIcon('seal') : state === 'can' ? uiIcon('check') : uiIcon('close'), document.createTextNode(text));
  return b;
}

function facts(rows: [string, string | Node][]): HTMLElement {
  const dl = el('dl', 'sdq-codex__facts');
  for (const [k, v] of rows) {
    if (!v) continue;
    const dd = el('dd');
    dd.append(v);
    dl.append(el('dt', undefined, k), dd);
  }
  return dl;
}

export function mountRogueCodex(rules: Ruleset): RogueCodex {
  injectStyles();
  const pl = (): 'pt' | 'en' => (loc() === 'en' ? 'en' : 'pt');
  const root = el('section', 'sdq-codex');
  root.setAttribute('data-testid', 'rogue-codex');
  const title = el('h2');
  title.id = 'sdq-codex-title';
  root.setAttribute('aria-labelledby', title.id);
  const lead = el('p', 'sdq-codex__lead');

  const filters = el('fieldset', 'sdq-codex__filters');
  const legend = el('legend');
  const famField = el('label', 'sdq-codex__field');
  const famLabel = el('span');
  const famSelect = el('select');
  famSelect.setAttribute('data-testid', 'codex-family');
  famField.append(famLabel, famSelect);
  const stateBox = el('div', 'sdq-codex__states');
  stateBox.setAttribute('role', 'group');
  stateBox.setAttribute('data-testid', 'codex-state');
  const stateButtons = (['all', 'can', 'locked', 'active'] as StateFilter[]).map((s) => {
    const b = el('button', 'sdq-codex__state');
    b.type = 'button';
    b.dataset.filter = s;
    b.setAttribute('data-testid', `codex-state-${s}`);
    return b;
  });
  stateBox.append(...stateButtons);
  filters.append(legend, famField, stateBox);
  const count = el('p', 'sdq-codex__count');
  count.setAttribute('role', 'status');
  count.setAttribute('data-testid', 'codex-count');
  const body = el('div');
  root.append(title, lead, filters, count, body);

  let family: FamilyFilter = 'all';
  let stateFilter: StateFilter = 'all';
  let status: CodexStatus | null = null;
  let run: RunState | null = null;

  const fillSelect = (): void => {
    const opt = (value: string, label: string): HTMLOptionElement => {
      const o = el('option', undefined, label);
      o.value = value;
      return o;
    };
    const curseGroup = el('optgroup');
    curseGroup.label = t('rogueCodex.familyCurses');
    curseGroup.append(...CURSE_FAMILIES.map((f) => opt(`curse:${f}`, t(`rogueScreen.family.${f}`))));
    const boonGroup = el('optgroup');
    boonGroup.label = t('rogueCodex.familyBoons');
    boonGroup.append(...BOON_FAMILIES.map((f) => opt(`boon:${f}`, t(`rogueScreen.boonFamily.${f}`))));
    famSelect.replaceChildren(opt('all', t('rogueCodex.familyAll')), curseGroup, boonGroup);
    famSelect.value = family;
  };

  const paint = (): void => {
    title.textContent = t('rogueCodex.title');
    lead.textContent = t('rogueCodex.lead');
    legend.textContent = t('rogueCodex.filters');
    famLabel.textContent = t('rogueCodex.family');
    stateBox.setAttribute('aria-label', t('rogueCodex.state'));
    for (const b of stateButtons) {
      const f = b.dataset.filter as StateFilter;
      b.textContent = f === 'all' ? t('rogueCodex.stateAll') : t(`rogueCodex.state.${f}`);
      b.setAttribute('aria-pressed', String(f === stateFilter));
    }
    if (!status || !run) return;
    const st = status;
    const showState = (s: CodexState): boolean => stateFilter === 'all' || stateFilter === s;
    let shown = 0;
    const total = CURSES.length + RELICS.length + BOONS.length;
    const sections: HTMLElement[] = [];

    const section = (key: string, icon: SVGSVGElement, items: HTMLElement[], testId: string): void => {
      if (items.length === 0) return;
      const sec = el('section', 'sdq-codex__section');
      sec.setAttribute('data-testid', testId);
      const h = el('h3');
      h.append(icon, document.createTextNode(`${t(key)} · ${items.length}`));
      const ul = el('ul', 'sdq-codex__list');
      ul.append(...items);
      sec.append(h, ul);
      sections.push(sec);
    };

    const curseItems: HTMLElement[] = [];
    if (family === 'all' || family.startsWith('curse:')) {
      for (const def of CURSES) {
        if (family !== 'all' && family !== `curse:${def.family}`) continue;
        const s = st.curses.get(def.id)!;
        if (!showState(s.state)) continue;
        const li = el('li', 'sdq-codex__item');
        li.dataset.rarity = def.rarity;
        li.dataset.state = s.state;
        li.setAttribute('data-testid', `codex-curse-${def.id}`);
        const top = el('div', 'sdq-codex__top');
        top.append(curseIcon(def.family), el('span', 'sdq-codex__name', curseLabel(def.id)));
        const meta = el('span', 'sdq-codex__meta');
        meta.append(rarityIcon(def.rarity), document.createTextNode(tReplace('rogueCodex.meta', { rarity: rarityWord(def.rarity), family: t(`rogueScreen.family.${def.family}`), tier: tierText(def.maxTier) })));
        const text =
          s.state === 'active' ? tReplace('rogueCodex.badge.activeCurse', { tier: tierText(s.tier ?? 1) }) : s.state === 'can' ? t('rogueCodex.badge.can') : lockedText(s.why!, 'rogueCodex.badge.lockedCurse');
        li.append(
          top,
          meta,
          badge(s.state, text),
          facts([
            [t('rogueCodex.prereq'), describePrereq(def.prereq.anchor, pl())],
            [t('rogueCodex.effect'), curseEffect(def.id)],
            [t('rogueCodex.counter'), curseCounterNode(def.id)],
          ]),
        );
        curseItems.push(li);
      }
    }
    section('rogueCodex.curses', uiIcon('chain-broken'), curseItems, 'codex-curses');

    const relicItems: HTMLElement[] = [];
    if (family === 'all') {
      for (const def of RELICS) {
        const s = st.relics.get(def.id)!;
        if (!showState(s.state)) continue;
        const li = el('li', 'sdq-codex__item');
        li.dataset.rarity = def.rarity;
        li.dataset.state = s.state;
        li.setAttribute('data-testid', `codex-relic-${def.id}`);
        const top = el('div', 'sdq-codex__top');
        top.append(uiIcon('crown'), el('span', 'sdq-codex__name', relicLabel(def.id)));
        const meta = el('span', 'sdq-codex__meta');
        meta.append(rarityIcon(def.rarity), document.createTextNode(tReplace('rogueCodex.metaRelic', { rarity: rarityWord(def.rarity) })));
        const immune = def.immuneTo?.length ? tReplace('rogueCodex.immune', { list: def.immuneTo.map((id) => curseLabel(id)).join(', ') }) : '';
        li.append(
          top,
          meta,
          badge(s.state, s.state === 'active' ? (s.charges === 0 ? t('rogueCodex.badge.relicSpent') : t('rogueCodex.badge.owned')) : t('rogueCodex.badge.relicCan')),
          facts([
            [t('rogueCodex.effect'), loc() === 'en' ? def.effectEn : def.effectPt],
            [t('rogueCodex.counter'), immune],
          ]),
        );
        relicItems.push(li);
      }
    }
    section('rogueCodex.relics', uiIcon('crown'), relicItems, 'codex-relics');

    const boonItems: HTMLElement[] = [];
    if (family === 'all' || family.startsWith('boon:')) {
      for (const def of BOONS) {
        if (family !== 'all' && family !== `boon:${def.family}`) continue;
        const s = st.boons.get(def.id)!;
        if (!showState(s.state)) continue;
        const li = el('li', 'sdq-codex__item');
        li.dataset.rarity = def.rarity;
        li.dataset.state = s.state;
        li.setAttribute('data-testid', `codex-boon-${def.id}`);
        const top = el('div', 'sdq-codex__top');
        top.append(boonIcon(def.id), el('span', 'sdq-codex__name', boonLabel(def.id)));
        const meta = el('span', 'sdq-codex__meta');
        meta.append(rarityIcon(def.rarity), document.createTextNode(tReplace('rogueCodex.metaBoon', { rarity: rarityWord(def.rarity), family: t(`rogueScreen.boonFamily.${def.family}`), duration: boonDurationText(def) })));
        const text = s.state === 'active' ? tReplace('rogueCodex.badge.activeBoon', { left: boonLeft(s.boon!) }) : s.state === 'can' ? t('rogueCodex.badge.can') : lockedText(s.why!, 'rogueCodex.badge.lockedBoon');
        li.append(
          top,
          meta,
          badge(s.state, text),
          facts([
            [t('rogueCodex.prereq'), describePrereq(def.prereq, pl())],
            [t('rogueCodex.effect'), boonText(def.id)],
            [t('rogueCodex.lesson'), loc() === 'en' ? def.lessonEn : def.lessonPt],
          ]),
        );
        boonItems.push(li);
      }
    }
    section('rogueCodex.boons', boonMark(), boonItems, 'codex-boons');

    shown = curseItems.length + relicItems.length + boonItems.length;
    count.textContent = tReplace('rogueCodex.count', { n: shown, m: total });
    body.replaceChildren(...(sections.length ? sections : [el('p', 'sdq-codex__empty', t('rogueCodex.empty'))]));
  };

  famSelect.addEventListener('change', () => {
    family = famSelect.value as FamilyFilter;
    paint();
  });
  for (const b of stateButtons) {
    b.addEventListener('click', () => {
      stateFilter = b.dataset.filter as StateFilter;
      paint();
    });
  }
  fillSelect();
  paint();

  return {
    root,
    update(state, graph) {
      run = state;
      status = codexStatus(graph, state, rules, pl());
      fillSelect();
      paint();
    },
    destroy() {
      root.remove();
    },
  };
}

