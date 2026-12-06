import { getCurse, isCrossroadsRound, roundRps, type RunState, type Ruleset } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { uiIcon } from '../theme/runes';
import { INTERLUDE_CSS } from './rogue-interlude-styles';
import { boonIcon, curseIcon, rarityIcon, type RarityKey } from './rogue-glyphs';
import { boonLabel, boonLeft, curseLabel, fmtDec, fmtInt, relicLabel, tierText, usd } from './rogue-format';

/**
 * Shared frame of the two screens between waves (mockups escolha.html and bencao.html): the run bar, the
 * heading with what is active, the cards as a radiogroup, "Corrida até aqui" and the fixed footer.
 */
export interface InterludeOptions {
  testId: string;
  kind: 'crossroads' | 'blessing';
  state: RunState;
  rules: Ruleset;
  title: string;
  lead: string;
  /** Extra line under the lead (Juramento reminder, base forecast). */
  sublead?: string;
  groupLabel: string;
}

export interface Interlude {
  root: HTMLElement;
  /** Dimmed, blurred layer over the canvas; the drawing stays visible behind it. */
  veil: HTMLElement;
  bar: HTMLElement;
  scroll: HTMLElement;
  intro: HTMLElement;
  /** The radiogroup the screen fills with `role="radio"` cards. */
  group: HTMLElement;
  /** Carousel position marks (shown only in the portrait carousel). */
  dots: HTMLElement;
  /** Small note under the cards. */
  note: HTMLElement;
  /** Note and "Corrida até aqui" under the cards. */
  after: HTMLElement;
  foot: HTMLElement;
  /** Footer, left: the way out (Sacar e encerrar / Seguir sem bênção) and its note. */
  exit: HTMLElement;
  /** Footer, middle: what is at stake. */
  risk: HTMLElement;
  /** Hides the offer while held (or toggled) to look at the drawing behind. */
  peek: HTMLButtonElement;
  peekLabel: HTMLElement;
  primary: HTMLButtonElement;
  destroy(): void;
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export function rarityWord(rarity: RarityKey): string {
  return t(`rogueScreen.rarity.${rarity}`);
}

/** Rarity as shape + word, coloured by the card (RG-12.3). */
export function rarityTag(rarity: RarityKey): HTMLElement {
  const tag = el('span', 'sdq-ri-rar');
  tag.append(rarityIcon(rarity, 'sdq-ri-rar__icon'), document.createTextNode(rarityWord(rarity)));
  return tag;
}

function injectStyles(): void {
  if (document.getElementById('sdq-rogue-interlude-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-rogue-interlude-styles';
  style.textContent = INTERLUDE_CSS;
  document.head.append(style);
}

function runTitle(state: RunState): string {
  return state.mode === 'daily' ? t('rogue.title.daily') : tReplace('rogue.title.free', { seed: state.seed });
}

function hudItem(label: string, value: string, meter: { pct: number; color: string } | null, dOnly: boolean): HTMLElement {
  const item = el('div', `sdq-ri__hud-item${dOnly ? ' sdq-ri__d-only' : ''}`);
  const k = el('div', 'sdq-ri__hud-k');
  k.append(el('span', undefined, label), el('b', undefined, value));
  item.append(k);
  if (meter) {
    const bar = el('div', 'sdq-ri__meter');
    bar.setAttribute('aria-hidden', 'true');
    const fill = el('span');
    fill.style.width = `${Math.max(0, Math.min(100, Math.round(meter.pct)))}%`;
    fill.style.setProperty('--c', meter.color);
    bar.append(fill);
    item.append(bar);
  }
  return item;
}

function bar(state: RunState, rules: Ruleset): HTMLElement {
  const root = el('header', 'sdq-ri__bar');
  const title = el('div', 'sdq-ri__bar-title');
  const sub = el('small', undefined, tReplace('rogueScreen.bar.done', { n: state.round, m: rules.rounds }));
  const seed = el('span', 'sdq-ri__d-only', ` · ${state.mode === 'daily' && state.dailyDate ? tReplace('rogueScreen.bar.seed', { seed: state.dailyDate }) : tReplace('rogueScreen.bar.seed', { seed: state.seed })}`);
  sub.append(seed);
  title.append(el('b', undefined, runTitle(state)), sub);
  const hud = el('div', 'sdq-ri__hud');
  const { value, max } = state.integrity;
  const integrity = hudItem(t('rogue.hud.integrity'), `${value}/${max}`, { pct: (value / Math.max(1, max)) * 100, color: value <= max * 0.3 ? 'var(--g-hot)' : value <= max * 0.6 ? 'var(--g-warn)' : 'var(--g-ok)' }, false);
  integrity.setAttribute('role', 'meter');
  integrity.setAttribute('aria-label', t('rogue.hud.integrity'));
  integrity.setAttribute('aria-valuemin', '0');
  integrity.setAttribute('aria-valuemax', String(max));
  integrity.setAttribute('aria-valuenow', String(value));
  integrity.setAttribute('data-testid', 'rogue-screen-integrity');
  hud.append(integrity, hudItem(t('rogue.hud.spoils'), fmtInt(state.spoils), null, true));
  const last = state.rounds[state.rounds.length - 1]?.wave;
  if (last && last.capUsd > 0) {
    const ratio = last.costUsd / last.capUsd;
    const purse = hudItem(t('rogue.hud.cost'), `${usd(last.costUsd)} / ${usd(last.capUsd)}`, { pct: ratio * 100, color: ratio > 1 ? 'var(--g-hot)' : ratio > 0.85 ? 'var(--g-warn)' : 'var(--g-ok)' }, true);
    purse.setAttribute('role', 'meter');
    purse.setAttribute('aria-label', t('rogueScreen.bar.costAria'));
    purse.setAttribute('aria-valuemin', '0');
    purse.setAttribute('aria-valuemax', String(Math.round(last.capUsd)));
    purse.setAttribute('aria-valuenow', String(Math.round(last.costUsd)));
    hud.append(purse);
  }
  root.append(title, hud);
  return root;
}

function activeChips(state: RunState, withBoons: boolean): HTMLElement {
  const box = el('div', 'sdq-ri__active');
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', t('rogueScreen.active.region'));
  box.setAttribute('data-testid', 'rogue-screen-active');
  box.append(el('span', undefined, withBoons ? t('rogueScreen.active.all') : t('rogueScreen.active.curses')));
  if (state.curses.length === 0 && !(withBoons && state.boons.length > 0)) box.append(el('span', undefined, t('rogueScreen.active.none')));
  for (const c of state.curses) {
    const chip = el('span', 'sdq-ri__chip');
    chip.dataset.kind = 'curse';
    const def = getCurse(c.curseId);
    if (def) chip.append(curseIcon(def.family));
    chip.append(document.createTextNode(tReplace('rogueScreen.chip.curse', { name: curseLabel(c.curseId), tier: tierText(c.tier) })));
    box.append(chip);
  }
  if (withBoons) {
    for (const b of state.boons) {
      const chip = el('span', 'sdq-ri__chip');
      chip.dataset.kind = 'boon';
      chip.append(boonIcon(b.boonId), document.createTextNode(tReplace('rogueScreen.chip.boon', { name: boonLabel(b.boonId), left: boonLeft(b) })));
      box.append(chip);
    }
  }
  box.append(el('span', undefined, tReplace('rogueScreen.relics', { list: state.relics.length ? state.relics.map((r) => relicLabel(r.relicId)).join(', ') : t('rogue.relics.none') })));
  return box;
}

function listText(items: number[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')}${t('rogueScreen.track.and')}${items[items.length - 1]}`;
}

/** "Corrida até aqui": played rounds with their verdict, the next one, the load of the ones to come. */
export function runTrack(state: RunState, rules: Ruleset, kind: 'crossroads' | 'blessing'): HTMLElement {
  const sec = el('section', 'sdq-ri__track');
  sec.setAttribute('data-testid', 'rogue-screen-track');
  const h = el('h2', undefined, t('rogueScreen.track.title'));
  h.id = `sdq-ri-track-${kind}`;
  sec.setAttribute('aria-labelledby', h.id);
  const ol = el('ol', 'sdq-ri__rounds');
  const next = state.round + 1;
  const crossRounds: number[] = [];
  for (let n = 1; n <= rules.rounds; n++) {
    const li = el('li');
    const rec = state.rounds.find((r) => r.round === n);
    const rps = fmtInt(roundRps(n, rules));
    let word: string;
    if (rec) {
      li.dataset.state = rec.wave.outcome;
      word = rec.wave.outcome === 'clean' ? t('rogue.outcome.clean') : `−${rec.damage}`;
      li.setAttribute('aria-label', tReplace('rogueScreen.track.cellPlayed', { n, verdict: rec.wave.outcome === 'clean' ? t('rogue.outcome.clean') : `${t('rogue.outcome.wounded')}, −${rec.damage}` }));
    } else if (n === next) {
      li.dataset.state = 'next';
      word = t('rogueScreen.track.now');
      li.setAttribute('aria-label', tReplace('rogueScreen.track.cellNext', { n, rps }));
    } else {
      word = rps;
      li.setAttribute('aria-label', tReplace('rogueScreen.track.cellFuture', { n, rps }));
    }
    if (isCrossroadsRound(n, rules)) {
      li.dataset.cross = '';
      crossRounds.push(n);
    }
    if (kind === 'blessing' && rules.boons.rounds.includes(n)) li.dataset.boon = '';
    const num = el('span', 'n', String(n));
    const w = el('span', 'w', word);
    num.setAttribute('aria-hidden', 'true');
    w.setAttribute('aria-hidden', 'true');
    li.append(num, w);
    ol.append(li);
  }
  const mult = fmtDec(rules.score.victoryNum / rules.score.victoryDen, 2);
  const note =
    kind === 'crossroads'
      ? tReplace('rogueScreen.track.noteCross', { list: listText(crossRounds), m: rules.rounds, mult })
      : tReplace('rogueScreen.track.noteBoon', { list: listText([...rules.boons.rounds]) });
  sec.append(h, ol, el('p', 'sdq-ri__track-note', note));
  return sec;
}

/**
 * Modal isolation: everything outside `root` becomes `inert` and hidden from assistive tech while the
 * screen is open (the canvas behind cannot be reached by Tab, touch or a screen reader). Returns the undo.
 */
export function isolateModal(root: HTMLElement): () => void {
  const touched = new Map<HTMLElement, { inert: boolean; hidden: string | null }>();
  const hide = (el: Element): void => {
    if (!(el instanceof HTMLElement) || touched.has(el) || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return;
    touched.set(el, { inert: el.inert === true, hidden: el.getAttribute('aria-hidden') });
    el.inert = true;
    el.setAttribute('aria-hidden', 'true');
  };
  const observers: MutationObserver[] = [];
  for (let node: HTMLElement | null = root; node && node !== document.body; node = node.parentElement) {
    const keep = node;
    const parent = node.parentElement;
    if (!parent) break;
    for (const sib of [...parent.children]) if (sib !== keep) hide(sib);
    if (typeof MutationObserver === 'function') {
      const mo = new MutationObserver((records) => {
        for (const r of records) for (const added of r.addedNodes) if (added !== keep && added instanceof Element) hide(added);
      });
      mo.observe(parent, { childList: true });
      observers.push(mo);
    }
  }
  return () => {
    for (const mo of observers) mo.disconnect();
    for (const [el, prev] of touched) {
      el.inert = prev.inert;
      if (prev.hidden == null) el.removeAttribute('aria-hidden');
      else el.setAttribute('aria-hidden', prev.hidden);
    }
  };
}

export function button(label: string, testId: string, primary = false): HTMLButtonElement {
  const b = el('button', `sdq-ri__btn${primary ? ' sdq-ri__btn--primary' : ''}`, label);
  b.type = 'button';
  b.setAttribute('data-testid', testId);
  return b;
}

export function mountInterlude(host: HTMLElement, options: InterludeOptions): Interlude {
  injectStyles();
  const { state, rules } = options;
  const root = el('div', 'sdq-ri');
  root.setAttribute('data-testid', options.testId);
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.dataset.kind = options.kind;
  root.dataset.enter = '';
  const veil = el('div', 'sdq-ri__veil');
  veil.setAttribute('aria-hidden', 'true');
  const scroll = el('div', 'sdq-ri__scroll');
  const main = el('main', 'sdq-ri__main');
  const intro = el('div', 'sdq-ri__intro');
  const text = el('div');
  const h1 = el('h1', undefined, options.title);
  h1.id = `${options.testId}-title`;
  h1.tabIndex = -1;
  root.setAttribute('aria-labelledby', h1.id);
  const lead = el('p', 'sdq-ri__lead', options.lead);
  lead.id = `${options.testId}-lead`;
  root.setAttribute('aria-describedby', lead.id);
  text.append(h1, lead);
  if (options.sublead) text.append(el('p', 'sdq-ri__sublead', options.sublead));
  intro.append(text, activeChips(state, options.kind === 'blessing'));
  const group = el('div', 'sdq-ri__cards');
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', options.groupLabel);
  group.setAttribute('aria-required', 'true');
  const dots = el('div', 'sdq-ri__dots');
  dots.setAttribute('aria-hidden', 'true');
  const after = el('div', 'sdq-ri__after');
  const note = el('p', 'sdq-ri__note');
  const more = el('details', 'sdq-ri__more');
  more.append(el('summary', undefined, t('rogueScreen.track.title')), runTrack(state, rules, options.kind));
  after.append(note, more);
  main.append(intro, group, dots, after);
  scroll.append(main);

  const foot = el('footer', 'sdq-ri__foot');
  const exit = el('div', 'sdq-ri__exit');
  const risk = el('p', 'sdq-ri__risk');
  const peek = button('', `${options.testId}-peek`);
  peek.classList.add('sdq-ri__peek');
  peek.setAttribute('aria-pressed', 'false');
  peek.title = t('rogueScreen.offer.peekHint');
  const peekLabel = el('span', undefined, t('rogueScreen.offer.peek'));
  peek.append(uiIcon('eye'), peekLabel);
  const primary = button('', `${options.testId}-primary`, true);
  foot.append(exit, risk, peek, primary);
  const topBar = bar(state, rules);
  root.append(veil, topBar, scroll, foot);
  host.append(root);
  const release = isolateModal(root);
  h1.focus({ preventScroll: true });
  return {
    root,
    veil,
    bar: topBar,
    scroll,
    intro,
    group,
    dots,
    note,
    after,
    foot,
    exit,
    risk,
    peek,
    peekLabel,
    primary,
    destroy: () => {
      release();
      root.remove();
    },
  };
}

/**
 * Cards as a radiogroup (RG-12.1, RG-15.6): one tab stop, arrows move and select, Home/End jump,
 * Space selects, Enter on the selected card confirms (the main action), whether it was picked by key, click or tap.
 */
export function wireRadioCards(cards: HTMLElement[], onPick: (index: number) => void, onConfirm: () => void): { select(index: number, focus?: boolean): void } {
  const select = (i: number, focus = false): void => {
    cards.forEach((c, j) => {
      c.setAttribute('aria-checked', String(j === i));
      c.tabIndex = j === i ? 0 : -1;
    });
    if (focus) cards[i]?.focus();
    onPick(i);
  };
  cards.forEach((card, i) => {
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', 'false');
    card.tabIndex = i === 0 ? 0 : -1;
    card.addEventListener('click', () => select(i));
    card.addEventListener('keydown', (ev) => {
      const n = cards.length;
      const move = (to: number): void => {
        ev.preventDefault();
        select(((to % n) + n) % n, true);
      };
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') move(i + 1);
      else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') move(i - 1);
      else if (ev.key === 'Home') move(0);
      else if (ev.key === 'End') move(n - 1);
      else if (ev.key === ' ') {
        ev.preventDefault();
        select(i);
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        if (ev.repeat || ev.isComposing) return;
        if (card.getAttribute('aria-checked') === 'true') onConfirm();
        else select(i);
      }
    });
  });
  return { select };
}

export function pickedBadge(): HTMLElement {
  const b = el('span', 'sdq-rc__picked');
  b.setAttribute('aria-hidden', 'true');
  b.append(uiIcon('check'), document.createTextNode(t('rogueScreen.card.picked')));
  return b;
}

export function facts(rows: [string, string | Node][]): HTMLElement {
  const dl = el('dl', 'sdq-rc__facts');
  for (const [k, v] of rows) {
    const dd = el('dd');
    dd.append(v);
    dl.append(el('dt', undefined, k), dd);
  }
  return dl;
}
