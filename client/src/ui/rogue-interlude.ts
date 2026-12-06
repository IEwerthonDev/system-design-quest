import { getCurse, isCrossroadsRound, roundRps, type RunState, type Ruleset } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { uiIcon } from '../theme/runes';
import { MQ } from './breakpoints';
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
  /** The radiogroup the screen fills with `role="radio"` cards. */
  group: HTMLElement;
  /** Small note under the cards. */
  note: HTMLElement;
  /** Footer, left: the way out (Sacar e encerrar / Seguir sem bênção) and its note. */
  exit: HTMLElement;
  /** Footer, middle: what is at stake. */
  risk: HTMLElement;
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
  style.textContent = `
    .sdq-ri { position: fixed; inset: 0; z-index: 60; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; background: var(--g-abyss); color: var(--g-bone); font: 15px/1.45 var(--g-font-body); }
    .sdq-ri * { box-sizing: border-box; }
    .sdq-ri h1, .sdq-ri h2, .sdq-ri p, .sdq-ri ol, .sdq-ri dl, .sdq-ri dd { margin: 0; }
    .sdq-ri__bar { display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 0 16px; background: var(--g-crypt); border-bottom: 1px solid var(--g-line-iron); }
    .sdq-ri__bar-title { min-width: 0; flex: 1; }
    .sdq-ri__bar-title b { display: block; font: 700 17px/1.15 var(--g-font-body); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sdq-ri__bar-title small { font: 500 13px var(--g-font-body); color: var(--g-dust); }
    .sdq-ri__hud { display: flex; align-items: center; gap: 20px; }
    .sdq-ri__hud-item { display: grid; gap: 3px; min-width: 120px; }
    .sdq-ri__hud-k { display: flex; justify-content: space-between; gap: 8px; font: 500 13px var(--g-font-body); color: var(--g-dust); white-space: nowrap; }
    .sdq-ri__hud-k b { font: 600 13px var(--g-font-mono); color: var(--g-bone); font-variant-numeric: tabular-nums; }
    .sdq-ri__meter { height: 4px; background: var(--g-stone-hi); border-radius: 2px; overflow: hidden; }
    .sdq-ri__meter span { display: block; height: 100%; background: var(--c, var(--g-ok)); }
    .sdq-ri__scroll { overflow: auto; overscroll-behavior: contain; }
    .sdq-ri__main { width: min(1320px, 100% - 48px); margin: 0 auto; padding: 24px 0 20px; display: grid; gap: 16px; align-content: start; }
    .sdq-ri__intro { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px 32px; align-items: end; }
    .sdq-ri__intro h1 { font: 700 44px/1.05 var(--g-font-display); }
    .sdq-ri__intro h1:focus, .sdq-ri__intro h1:focus-visible { outline: none; box-shadow: none; }
    .sdq-ri__lead { font-size: 17px; color: var(--g-ash); max-width: 66ch; }
    .sdq-ri__sublead { font-size: 15px; color: var(--g-dust); max-width: 66ch; margin-top: 4px !important; }
    .sdq-ri__active { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: flex-end; font-size: 14px; color: var(--g-dust); }
    .sdq-ri__chip { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 2px 10px 2px 8px; border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); background: var(--g-crypt); color: var(--g-bone); font-size: 14px; white-space: nowrap; }
    .sdq-ri__chip svg { width: 16px; height: 16px; color: var(--g-hot); flex: none; }
    .sdq-ri__chip[data-kind="boon"] svg { color: var(--g-ok); }
    .sdq-ri__cards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; padding-top: 6px; }
    .sdq-ri__cards[data-count="2"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .sdq-ri__cards[data-count="1"] { grid-template-columns: minmax(0, 520px); }
    .sdq-ri__note { font-size: 14px; color: var(--g-ash); }
    .sdq-ri__note:empty { display: none; }

    .sdq-rc { --rc: var(--g-normal); position: relative; display: grid; grid-template-rows: auto auto 1fr auto auto; gap: 12px; padding: 18px 18px 16px; background: var(--g-crypt); border: 1px solid color-mix(in srgb, var(--rc) 45%, var(--g-line-iron)); border-radius: var(--g-r-panel); cursor: pointer; text-align: left; min-width: 0; }
    .sdq-rc:hover { border-color: var(--g-arcane-hi); background: var(--g-stone); }
    .sdq-rc:focus-visible { outline: 2px solid transparent; box-shadow: var(--g-focus); }
    .sdq-rc[data-rarity="magic"] { --rc: var(--g-magic); }
    .sdq-rc[data-rarity="rare"] { --rc: var(--g-rare); }
    .sdq-rc[data-rarity="unique"], .sdq-rc[data-rarity="legendary"] { --rc: var(--g-unique); }
    .sdq-rc[aria-checked="true"] { border: 2px solid var(--g-arcane); padding: 17px 17px 15px; background: color-mix(in srgb, var(--g-arcane-night) 55%, var(--g-crypt)); }
    .sdq-rc__picked { display: none; position: absolute; top: -12px; right: 14px; align-items: center; gap: 4px; padding: 3px 8px; font: 700 13px var(--g-font-body); color: var(--g-ink); background: var(--g-arcane); border-radius: var(--g-r-ctl); }
    .sdq-rc__picked svg { width: 16px; height: 16px; }
    .sdq-rc[aria-checked="true"] .sdq-rc__picked { display: inline-flex; }
    .sdq-rc__head { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 12px; align-items: center; }
    .sdq-rc__sigil { grid-row: span 2; width: 44px; height: 44px; display: grid; place-items: center; border-radius: 50%; background: var(--g-abyss); border: 1px solid color-mix(in srgb, var(--rc) 55%, transparent); color: var(--rc); }
    .sdq-rc__sigil svg { width: 26px; height: 26px; }
    .sdq-rc__name { font: 700 22px/1.15 var(--g-font-body); color: var(--rc); text-wrap: balance; }
    .sdq-rc__meta { font: 500 14px/1.3 var(--g-font-body); color: var(--g-ash); }
    .sdq-ri-rar { display: inline-flex; align-items: center; gap: 3px; color: var(--rc, var(--g-normal)); }
    .sdq-ri-rar__icon { width: 14px; height: 14px; flex: none; }
    .sdq-rc__row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font: 500 14px var(--g-font-body); color: var(--g-ash); }
    .sdq-rc__pips { display: inline-flex; gap: 4px; }
    .sdq-rc__pips i { width: 9px; height: 9px; transform: rotate(45deg); border: 1px solid var(--g-line-rune); }
    .sdq-rc__pips i.on { background: var(--g-hot); border-color: var(--g-hot); }
    .sdq-rc__waves { display: inline-flex; gap: 3px; }
    .sdq-rc__waves i { min-width: 20px; height: 20px; padding: 0 3px; display: inline-grid; place-items: center; font: 600 12px var(--g-font-mono); font-style: normal; color: var(--g-dust); border: 1px solid var(--g-line-iron); border-radius: 3px; }
    .sdq-rc__waves i.on { color: var(--g-ink); background: var(--g-ok); border-color: var(--g-ok); }
    .sdq-rc__target { margin-left: auto; font: 500 13px var(--g-font-mono); color: var(--g-ash); white-space: nowrap; }
    .sdq-rc__body { display: grid; gap: 10px; align-content: start; }
    .sdq-rc__effect { font-size: 16px; line-height: 1.45; color: var(--g-bone); }
    .sdq-rc__facts { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 12px; font-size: 14px; line-height: 1.35; }
    .sdq-rc__facts dt { color: var(--g-dust); }
    .sdq-rc__facts dd { color: var(--g-ash); }
    .sdq-rc__impact { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 10px; align-items: start; padding: 10px 12px; border-radius: var(--g-r-panel); background: var(--g-stone); }
    .sdq-rc__impact svg { width: 20px; height: 20px; margin-top: 1px; color: var(--g-ok); }
    .sdq-rc__impact b { font-weight: 700; font-size: 15px; color: var(--g-ok); }
    .sdq-rc__impact span { grid-column: 2; font-size: 14px; color: var(--g-ash); }
    .sdq-rc__impact[data-state="hot"] { background: var(--g-hot-night); }
    .sdq-rc__impact[data-state="hot"] svg, .sdq-rc__impact[data-state="hot"] b { color: var(--g-hot); }
    .sdq-rc__impact[data-state="info"] svg, .sdq-rc__impact[data-state="info"] b { color: var(--g-arcane-hi); }
    .sdq-rc__impact .was { color: var(--g-hot); }
    .sdq-rc__foot { display: flex; align-items: center; gap: 10px; padding-top: 12px; border-top: 1px solid var(--g-line-iron); font-size: 15px; }
    .sdq-rc__foot svg { width: 22px; height: 22px; flex: none; color: var(--g-unique); }
    .sdq-rc__foot-k { color: var(--g-dust); }
    .sdq-rc__lesson { padding-top: 12px; border-top: 1px solid var(--g-line-iron); font-size: 14px; color: var(--g-ash); }
    .sdq-rc__lesson b { color: var(--g-bone); }

    .sdq-ri__track { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px 24px; align-items: center; padding: 16px 18px; background: var(--g-crypt); border: 1px solid var(--g-line-iron); border-radius: var(--g-r-panel); }
    .sdq-ri__track h2 { font: 700 17px/1.2 var(--g-font-body); }
    .sdq-ri__track-note { grid-column: 1 / -1; font-size: 14px; color: var(--g-ash); }
    .sdq-ri__rounds { list-style: none; padding: 0; display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 6px; }
    .sdq-ri__rounds li { position: relative; display: grid; gap: 4px; justify-items: center; padding: 8px 0 6px; border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl); font: 500 13px var(--g-font-body); color: var(--g-dust); }
    .sdq-ri__rounds li .n { font: 600 13px var(--g-font-mono); color: var(--g-bone); }
    .sdq-ri__rounds li[data-state="clean"] { border-color: color-mix(in srgb, var(--g-ok) 55%, transparent); }
    .sdq-ri__rounds li[data-state="clean"] .w { color: var(--g-ok); }
    .sdq-ri__rounds li[data-state="wounded"] { border-color: color-mix(in srgb, var(--g-hot) 60%, transparent); background: var(--g-hot-night); }
    .sdq-ri__rounds li[data-state="wounded"] .w { color: var(--g-hot); }
    .sdq-ri__rounds li[data-state="next"] { border: 2px solid var(--g-arcane); color: var(--g-bone); }
    .sdq-ri__rounds li[data-cross]::after { content: ''; position: absolute; right: -7px; top: 50%; width: 8px; height: 8px; transform: translate(0, -50%) rotate(45deg); background: var(--g-crypt); border: 1px solid var(--g-arcane); z-index: 1; }
    .sdq-ri__rounds li[data-boon]::before { content: ''; position: absolute; top: -5px; left: 50%; width: 8px; height: 8px; transform: translateX(-50%); border-radius: 50%; background: var(--g-crypt); border: 1px solid var(--g-ok); }

    .sdq-ri__foot { display: flex; align-items: center; gap: 16px; padding: 12px 24px calc(12px + env(safe-area-inset-bottom, 0px)); background: var(--g-crypt); border-top: 1px solid var(--g-line-iron); }
    .sdq-ri__exit { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .sdq-ri__exit p { font-size: 14px; color: var(--g-ash); max-width: 32ch; }
    .sdq-ri__exit p b, .sdq-ri__risk b { color: var(--g-bone); font-family: var(--g-font-mono); font-weight: 600; }
    .sdq-ri .sdq-ri__risk { margin-left: auto; font-size: 14px; color: var(--g-ash); text-align: right; max-width: 46ch; }
    .sdq-ri__btn { min-height: 44px; padding: 0 16px; border-radius: var(--g-r-ctl); border: 1px solid var(--g-line-rune); background: none; color: var(--g-bone); font: 700 15px var(--g-font-body); cursor: pointer; white-space: nowrap; flex: none; }
    .sdq-ri__btn:hover:not(:disabled) { border-color: var(--g-ash); background: var(--g-stone); }
    .sdq-ri__btn:focus-visible { outline: 2px solid transparent; box-shadow: var(--g-focus); }
    .sdq-ri__btn--primary { min-height: 52px; padding: 0 24px; font-size: 17px; background: var(--g-parchment); border-color: var(--g-parchment); color: var(--g-ink); }
    .sdq-ri__btn--primary:hover:not(:disabled) { background: var(--g-parchment-hi); border-color: var(--g-parchment-hi); }
    .sdq-ri__btn:disabled { opacity: 0.55; cursor: not-allowed; }

    @media (prefers-reduced-motion: no-preference) {
      .sdq-ri[data-enter] .sdq-rc { animation: sdq-ri-in 420ms var(--g-ease, ease-out) both; }
      .sdq-ri[data-enter] .sdq-rc:nth-child(2) { animation-delay: 80ms; }
      .sdq-ri[data-enter] .sdq-rc:nth-child(3) { animation-delay: 160ms; }
      @keyframes sdq-ri-in { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
    }
    @media (max-width: 1180px) {
      .sdq-ri__cards, .sdq-ri__cards[data-count="2"] { grid-template-columns: minmax(0, 1fr); }
      .sdq-ri__intro { grid-template-columns: minmax(0, 1fr); }
      .sdq-ri__active { justify-content: flex-start; }
    }
    @media ${MQ.touch}, (max-width: 900px) {
      .sdq-ri__bar { padding: 0 12px; gap: 8px; }
      .sdq-ri__hud { gap: 12px; }
      .sdq-ri__hud-item { min-width: 0; }
      .sdq-ri__d-only { display: none !important; }
      .sdq-ri__main { width: calc(100% - 24px); padding: 16px 0 12px; gap: 12px; }
      .sdq-ri__intro h1 { font-size: 34px; }
      .sdq-ri__lead { font-size: 15px; }
      .sdq-rc { padding: 14px; gap: 10px; }
      .sdq-rc[aria-checked="true"] { padding: 13px; }
      .sdq-rc__name { font-size: 20px; }
      .sdq-rc__effect { font-size: 15px; }
      .sdq-rc__facts { font-size: 13px; }
      .sdq-ri__track { grid-template-columns: minmax(0, 1fr); padding: 12px; }
      .sdq-ri__rounds { grid-template-columns: repeat(5, minmax(0, 1fr)); row-gap: 10px; }
      .sdq-ri__rounds li[data-cross]:nth-child(5)::after { display: none; }
      .sdq-ri__foot { flex-wrap: wrap; gap: 8px; padding: 10px 12px calc(10px + env(safe-area-inset-bottom, 0px)); }
      .sdq-ri__risk { display: none; }
      .sdq-ri__exit { order: 2; width: 100%; justify-content: space-between; }
      .sdq-ri__exit p { font-size: 13px; }
      .sdq-ri__btn--primary { order: 1; width: 100%; }
    }
    @media (orientation: landscape) and (max-height: 500px) {
      .sdq-ri__bar { min-height: 44px; padding: 0 max(12px, env(safe-area-inset-right)) 0 max(12px, env(safe-area-inset-left)); }
      .sdq-ri__main { width: auto; margin: 0 max(12px, env(safe-area-inset-right)) 0 max(12px, env(safe-area-inset-left)); padding: 8px 0; gap: 8px; }
      .sdq-ri__intro h1 { font-size: 26px; }
      .sdq-ri__lead { font-size: 14px; line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; max-width: none; }
      .sdq-ri__sublead, .sdq-ri__active, .sdq-ri__track, .sdq-ri__note { display: none; }
      .sdq-ri__cards, .sdq-ri__cards[data-count="2"] { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
      .sdq-ri__cards[data-count="2"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .sdq-rc { padding: 10px; gap: 8px; }
      .sdq-rc[aria-checked="true"] { padding: 9px; }
      .sdq-rc__sigil { width: 36px; height: 36px; }
      .sdq-rc__sigil svg { width: 22px; height: 22px; }
      .sdq-rc__name { font-size: 17px; }
      .sdq-rc__meta, .sdq-rc__row { font-size: 13px; }
      .sdq-rc__target { flex-basis: 100%; margin-left: 0; }
      .sdq-rc__effect { font-size: 14px; line-height: 1.35; }
      .sdq-rc__facts, .sdq-rc__lesson { display: none; }
      .sdq-rc__impact { padding: 6px 8px; }
      .sdq-rc__impact b { font-size: 14px; }
      .sdq-rc__impact span { font-size: 13px; }
      .sdq-rc__foot { padding-top: 8px; font-size: 14px; }
      .sdq-ri__foot { flex-wrap: nowrap; gap: 12px; padding: 8px max(12px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); }
      .sdq-ri__exit { order: 0; width: auto; justify-content: flex-start; }
      .sdq-ri__exit p { max-width: 24ch; }
      .sdq-ri__btn--primary { order: 2; width: auto; margin-left: auto; min-width: 260px; }
    }
  `;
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
  root.dataset.enter = '';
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
  const note = el('p', 'sdq-ri__note');
  main.append(intro, group, note, runTrack(state, rules, options.kind));
  scroll.append(main);

  const foot = el('footer', 'sdq-ri__foot');
  const exit = el('div', 'sdq-ri__exit');
  const risk = el('p', 'sdq-ri__risk');
  const primary = button('', `${options.testId}-primary`, true);
  foot.append(exit, risk, primary);
  root.append(bar(state, rules), scroll, foot);
  root.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
    }
  });
  host.append(root);
  const release = isolateModal(root);
  h1.focus({ preventScroll: true });
  return {
    root,
    group,
    note,
    exit,
    risk,
    primary,
    destroy: () => {
      release();
      root.remove();
    },
  };
}

/**
 * Cards as a radiogroup (RG-12.1, RG-15.6): one tab stop, arrows move and select, Home/End jump,
 * Space selects, Enter on the selected card confirms (the main action).
 */
export function wireRadioCards(cards: HTMLElement[], onPick: (index: number) => void, onConfirm: () => void): { select(index: number, focus?: boolean): void } {
  let selected = -1;
  const select = (i: number, focus = false): void => {
    selected = i;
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
        if (selected === i) onConfirm();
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

export function facts(rows: [string, string][]): HTMLElement {
  const dl = el('dl', 'sdq-rc__facts');
  for (const [k, v] of rows) dl.append(el('dt', undefined, k), el('dd', undefined, v));
  return dl;
}
