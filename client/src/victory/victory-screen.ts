import type { Locale, VictorySpoils } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { runeIcon, uiIcon, type UiGlyph } from '../theme/runes';
import { starIcon } from '../ui/mission-panel';
import type { FxEvent } from '../vfx/fx-events';
import { lootView } from './loot-view';

export interface VictoryActions {
  next?: (() => void) | null;
  review?: (() => void) | null;
  replay?: (() => void) | null;
  /** Closes the screen and leaves the verdict behind it in view. */
  details(): void;
}

export interface VictoryScreenOptions {
  spoils: VictorySpoils;
  /** Mission kind under the title ("Encurtador de links"). */
  missionName: string;
  starTitle(id: string): string;
  /** A boss fell in this sitting: the title says so. */
  boss?: boolean;
  /** Reduced motion or effects off: everything at once, nothing flies. */
  still(): boolean;
  emit(event: FxEvent): void;
  actions: VictoryActions;
  locale(): Locale;
  schedule?(ms: number, fn: () => void): () => void;
}

export interface VictoryScreen {
  root: HTMLElement;
  /** Ends the reveal at once: every star and item shows, no more sounds. */
  skip(): void;
  isDone(): boolean;
  destroy(): void;
}

export const VICTORY_TIMING = { introMs: 500, scoreMs: 700, scoreSteps: 14, starMs: 320, lootMs: 480 } as const;

const ICON: Record<VictorySpoils['loot'][number]['kind'], UiGlyph> = {
  seal: 'seal',
  boss: 'skull',
  record: 'flame',
  gauge: 'scales',
  xp: 'spiral',
  level: 'crown',
  achievement: 'crown',
  mission: 'grimoire',
  runes: 'grimoire',
};

const STYLE_ID = 'sdq-victory-styles';

function injectStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .sdq-victory {
      position: fixed; inset: 0; z-index: 30; box-sizing: border-box; display: grid; place-items: center; overflow: hidden;
      padding: max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
      background: radial-gradient(ellipse at 50% 22%, color-mix(in srgb, var(--g-arcane) 24%, transparent), transparent 62%), color-mix(in srgb, var(--g-abyss) 95%, transparent);
      color: var(--g-bone); font: 400 15px/1.4 var(--g-font-body);
    }
    .sdq-victory__card {
      position: relative; box-sizing: border-box; width: min(600px, 100%); max-height: 100%; min-height: 0;
      display: grid; grid-template-rows: auto auto minmax(0, 1fr) auto; grid-template-areas: "head" "score" "loot" "actions"; gap: 14px;
      padding: 20px; overflow: hidden;
      background: var(--g-crypt); border: 1px solid var(--g-line-gold); border-radius: var(--g-r-panel);
      box-shadow: 0 0 0 1px var(--g-arcane-night), 0 20px 60px rgba(0, 0, 0, 0.6), 0 0 64px color-mix(in srgb, var(--g-arcane) calc(32% * var(--g-glow, 1)), transparent);
    }
    .sdq-victory__head { grid-area: head; display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 14px; padding-right: 72px; }
    .sdq-victory__sigil {
      width: 64px; height: 64px; display: grid; place-items: center; border-radius: 50%;
      color: var(--g-rare); border: 2px solid var(--g-rare); background: var(--g-abyss);
      box-shadow: 0 0 24px color-mix(in srgb, var(--g-rare) calc(45% * var(--g-glow, 1)), transparent);
    }
    .sdq-victory__sigil svg { width: 34px; height: 34px; }
    .sdq-victory__kicker { margin: 0; font: 700 12px/1.2 var(--g-font-body); letter-spacing: 0.12em; text-transform: uppercase; color: var(--g-arcane-hi); }
    .sdq-victory__title { margin: 2px 0; font: 700 40px/1 var(--g-font-display); color: var(--g-rare); text-shadow: 0 0 18px color-mix(in srgb, var(--g-rare) calc(40% * var(--g-glow, 1)), transparent); }
    .sdq-victory__mission { margin: 0; color: var(--g-ash); overflow-wrap: anywhere; }
    .sdq-victory__skip {
      position: absolute; top: 12px; right: 12px; min-width: 44px; min-height: 44px; padding: 0 12px;
      background: none; border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); color: var(--g-bone);
      font: 600 14px var(--g-font-body); cursor: pointer;
    }
    .sdq-victory__skip[hidden] { display: none; }
    .sdq-victory__score { grid-area: score; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 20px; padding: 10px 14px; border-radius: var(--g-r-ctl); background: var(--g-stone); }
    .sdq-victory__grade { display: flex; align-items: baseline; gap: 6px; }
    .sdq-victory__grade span { font: 600 13px var(--g-font-body); color: var(--g-dust); text-transform: uppercase; letter-spacing: 0.08em; }
    .sdq-victory__grade b { font: 700 40px/1 var(--g-font-mono); font-variant-numeric: tabular-nums; color: var(--g-bone); min-width: 2.2ch; }
    .sdq-victory__grade small { font: 500 16px var(--g-font-mono); color: var(--g-dust); }
    .sdq-victory__stars { display: grid; gap: 2px; }
    .sdq-victory__star-row { list-style: none; margin: 0; padding: 0 0 14px; display: flex; gap: 6px; }
    .sdq-victory__star { position: relative; width: 32px; height: 32px; color: var(--g-dust); }
    .sdq-victory__star .sdq-star { width: 32px; height: 32px; }
    .sdq-victory__star[data-done="true"][data-shown="true"] { color: var(--g-rare); filter: drop-shadow(0 0 6px color-mix(in srgb, var(--g-rare) calc(60% * var(--g-glow, 1)), transparent)); }
    .sdq-victory__star[data-shown="false"] .sdq-star path { fill: none; }
    .sdq-victory__star-new { position: absolute; left: 50%; bottom: -12px; transform: translateX(-50%); font: 700 10px/1 var(--g-font-body); color: var(--g-arcane-hi); text-transform: uppercase; }
    .sdq-victory__star[data-shown="false"] .sdq-victory__star-new { visibility: hidden; }
    .sdq-victory__star-count { margin: 0; font-size: 13px; color: var(--g-dust); }
    .sdq-victory__loot { grid-area: loot; min-height: 0; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 6px; }
    .sdq-victory__loot h3 { margin: 0; font: 700 13px var(--g-font-body); letter-spacing: 0.1em; text-transform: uppercase; color: var(--g-dust); }
    .sdq-victory__list { list-style: none; margin: 0; padding: 0 2px 0 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: grid; align-content: start; gap: 6px; }
    .sdq-victory__item {
      display: grid; grid-template-columns: 36px minmax(0, 1fr); align-items: center; gap: 2px 10px;
      padding: 8px 10px; border-radius: var(--g-r-ctl); background: var(--g-stone); border-left: 3px solid var(--g-normal);
    }
    .sdq-victory__item[data-rarity="magic"] { border-left-color: var(--g-magic); }
    .sdq-victory__item[data-rarity="rare"] { border-left-color: var(--g-rare); }
    .sdq-victory__item[data-rarity="unique"] { border-left-color: var(--g-unique); background: color-mix(in srgb, var(--g-unique) 10%, var(--g-stone)); }
    .sdq-victory__item[data-shown="false"] { visibility: hidden; }
    .sdq-victory__icon { grid-row: span 2; width: 36px; height: 36px; display: grid; place-items: center; color: var(--g-arcane-hi); }
    .sdq-victory__item[data-rarity="rare"] .sdq-victory__icon, .sdq-victory__item[data-rarity="unique"] .sdq-victory__icon { color: var(--g-rare); }
    .sdq-victory__icon svg { width: 26px; height: 26px; }
    .sdq-victory__item b { font: 700 15px/1.25 var(--g-font-body); overflow-wrap: anywhere; }
    .sdq-victory__item small { font-size: 13px; color: var(--g-ash); overflow-wrap: anywhere; }
    .sdq-victory__runes { display: inline-flex; flex-wrap: wrap; gap: 4px; margin-right: 6px; vertical-align: middle; }
    .sdq-victory__runes svg { width: 18px; height: 18px; color: var(--g-arcane-hi); }
    .sdq-victory__actions { grid-area: actions; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
    .sdq-victory__actions button {
      min-height: var(--g-touch); padding: 6px 10px; border-radius: var(--g-r-ctl); cursor: pointer;
      background: none; color: var(--g-bone); border: 1px solid var(--g-line-rune); font: 600 14px/1.2 var(--g-font-body);
    }
    .sdq-victory__actions .sdq-victory__next { grid-column: 1 / -1; min-height: 52px; border: 0; background: var(--g-parchment); color: var(--g-ink); font-size: 16px; font-weight: 700; }
    .sdq-victory button:focus-visible { outline: none; box-shadow: var(--g-focus); }
    .sdq-victory__actions button:hover { border-color: var(--g-ash); }
    @keyframes sdq-victory-in { from { opacity: 0; transform: scale(0.94); } to { opacity: 1; transform: none; } }
    @keyframes sdq-victory-item { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
    @keyframes sdq-victory-star { 0% { transform: scale(0.3); } 60% { transform: scale(1.25); } 100% { transform: none; } }
    .sdq-victory:not([data-still="true"]) .sdq-victory__card { animation: sdq-victory-in 320ms var(--g-ease); }
    .sdq-victory:not([data-still="true"]) .sdq-victory__item[data-shown="true"] { animation: sdq-victory-item 280ms var(--g-ease); }
    .sdq-victory:not([data-still="true"]) .sdq-victory__star[data-done="true"][data-shown="true"] { animation: sdq-victory-star 360ms var(--g-ease); }
    .sdq-victory[data-skipped="true"] * { animation: none !important; }
    html[data-reduce-motion] .sdq-victory * { animation: none !important; transition: none !important; }
    @media (prefers-reduced-motion: reduce) { .sdq-victory * { animation: none !important; transition: none !important; } }
    @media (max-width: 480px) {
      .sdq-victory__card { padding: 16px 14px; gap: 12px; }
      .sdq-victory__head { gap: 10px; padding-right: 64px; }
      .sdq-victory__sigil { width: 52px; height: 52px; }
      .sdq-victory__sigil svg { width: 28px; height: 28px; }
      .sdq-victory__title { font-size: 32px; }
      .sdq-victory__grade b { font-size: 34px; }
    }
    @media (orientation: landscape) and (max-height: 520px) {
      .sdq-victory__card {
        width: min(920px, 100%); padding: 12px 14px; gap: 10px 16px;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); grid-template-rows: auto minmax(0, 1fr) auto;
        grid-template-areas: "head loot" "score loot" "actions actions";
      }
      .sdq-victory__head { padding-right: 0; gap: 10px; }
      .sdq-victory__sigil { width: 44px; height: 44px; }
      .sdq-victory__sigil svg { width: 24px; height: 24px; }
      .sdq-victory__title { font-size: 28px; }
      .sdq-victory__score { align-self: start; padding: 8px 12px; }
      .sdq-victory__grade b { font-size: 30px; }
      .sdq-victory__skip { top: auto; right: auto; position: static; justify-self: start; }
      .sdq-victory__actions { grid-template-columns: 1.4fr repeat(3, minmax(0, 1fr)); }
      .sdq-victory__actions .sdq-victory__next { grid-column: auto; min-height: var(--g-touch); }
    }
  `;
  document.head.append(style);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, testId?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (testId) node.setAttribute('data-testid', testId);
  return node;
}

const windowSchedule = (ms: number, fn: () => void): (() => void) => {
  const id = window.setTimeout(fn, ms);
  return () => window.clearTimeout(id);
};

/**
 * The game's victory screen over the verdict (AD-119): the seal stamps in, the score counts up, the stars light one
 * by one and the loot comes in a piece at a time with its chime. "Pular", Esc, reduced motion or effects off show it
 * all at once.
 */
export function mountVictoryScreen(host: HTMLElement, options: VictoryScreenOptions): VictoryScreen {
  injectStyles();
  const { spoils } = options;
  const loc = options.locale();
  const schedule = options.schedule ?? windowSchedule;
  const still = options.still();
  const pending: Array<() => void> = [];
  let done = false;
  let destroyed = false;
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const root = el('div', 'sdq-victory', 'victory-screen');
  root.dataset.still = String(still);
  root.dataset.state = 'revealing';
  const card = el('section', 'sdq-victory__card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', 'sdq-victory-title');

  const head = el('header', 'sdq-victory__head');
  const sigil = el('div', 'sdq-victory__sigil');
  sigil.append(uiIcon('seal'));
  const words = el('div', '');
  const kicker = el('p', 'sdq-victory__kicker');
  kicker.textContent = t('victory.kicker', loc);
  const title = el('h2', 'sdq-victory__title', 'victory-title');
  title.id = 'sdq-victory-title';
  title.textContent = t(options.boss ? 'victory.title.boss' : 'victory.title', loc);
  const mission = el('p', 'sdq-victory__mission');
  mission.textContent = options.missionName;
  words.append(kicker, title, mission);
  head.append(sigil, words);

  const skipBtn = el('button', 'sdq-victory__skip', 'victory-skip');
  skipBtn.type = 'button';
  skipBtn.textContent = t('victory.skip', loc);
  skipBtn.setAttribute('aria-label', t('victory.skipAria', loc));

  const score = el('div', 'sdq-victory__score');
  const grade = el('p', 'sdq-victory__grade');
  grade.style.margin = '0';
  const gradeLabel = el('span', '');
  gradeLabel.textContent = t('victory.score', loc);
  const gradeValue = el('b', '', 'victory-score');
  gradeValue.setAttribute('aria-label', tReplace('victory.scoreAria', { score: spoils.score }, loc));
  const gradeMax = el('small', '');
  gradeMax.textContent = '/100';
  grade.append(gradeLabel, gradeValue, gradeMax);
  const starsBox = el('div', 'sdq-victory__stars');
  const starRow = el('ul', 'sdq-victory__star-row', 'victory-stars');
  const stars = spoils.stars.map((s) => {
    const li = el('li', 'sdq-victory__star', `victory-star-${s.id}`);
    li.dataset.done = String(s.done);
    li.dataset.shown = 'false';
    li.dataset.victoryItem = `star-${s.id}`;
    const label = tReplace(s.done ? 'victory.star.done' : 'victory.star.open', { title: options.starTitle(s.id) }, loc);
    li.title = label;
    const sr = el('span', 'sr-only');
    sr.textContent = label;
    li.append(starIcon(s.done), sr);
    if (s.fresh) {
      const tag = el('span', 'sdq-victory__star-new');
      tag.textContent = t('victory.star.new', loc);
      li.append(tag);
    }
    starRow.append(li);
    return li;
  });
  const starCount = el('p', 'sdq-victory__star-count');
  starCount.textContent = tReplace('victory.stars', { n: spoils.stars.filter((s) => s.done).length, total: spoils.stars.length }, loc);
  starsBox.append(starRow, starCount);
  score.append(grade, starsBox);

  const lootBox = el('section', 'sdq-victory__loot');
  const lootTitle = el('h3', '');
  lootTitle.textContent = t('victory.loot', loc);
  const list = el('ul', 'sdq-victory__list', 'victory-loot');
  const items = spoils.loot.map((item, i) => {
    const view = lootView(item, i, loc);
    const li = el('li', 'sdq-victory__item', `victory-loot-${item.kind}`);
    li.dataset.rarity = view.rarity;
    li.dataset.shown = 'false';
    li.dataset.victoryItem = view.id;
    if (item.kind === 'xp') li.dataset.xp = String(item.amount);
    const icon = el('span', 'sdq-victory__icon');
    icon.append(item.kind === 'runes' && item.runes[0] ? runeIcon(item.runes[0]) : uiIcon(ICON[item.kind]));
    const name = el('b', '');
    name.textContent = view.title;
    const detail = el('small', '');
    if (item.kind === 'runes') {
      const glyphs = el('span', 'sdq-victory__runes');
      for (const r of item.runes) glyphs.append(runeIcon(r));
      detail.append(glyphs);
    }
    detail.append(document.createTextNode(view.detail));
    li.append(icon, name, detail);
    list.append(li);
    return { li, view };
  });
  lootBox.append(lootTitle, list);

  const actions = el('div', 'sdq-victory__actions');
  const button = (testId: string, key: string, run: () => void, extra = ''): HTMLButtonElement => {
    const b = el('button', extra, testId);
    b.type = 'button';
    b.textContent = t(key, loc);
    b.addEventListener('click', run);
    return b;
  };
  const close = (): void => {
    screen.destroy();
    options.actions.details();
  };
  const act = (run: () => void) => (): void => {
    screen.destroy();
    run();
  };
  if (options.actions.next) actions.append(button('victory-next', 'victory.next', act(options.actions.next), 'sdq-victory__next'));
  if (options.actions.review) actions.append(button('victory-review', 'victory.review', act(options.actions.review)));
  if (options.actions.replay) actions.append(button('victory-replay', 'victory.replay', act(options.actions.replay)));
  actions.append(button('victory-details', 'victory.details', close));

  card.append(head, skipBtn, score, lootBox, actions);
  root.append(card);
  host.append(root);

  const publish = (): void => {
    if (typeof window === 'undefined' || !window.__GAME_STATE__) return;
    window.__GAME_STATE__.victory = {
      state: done ? 'done' : 'revealing',
      revealed: items.filter((x) => x.li.dataset.shown === 'true').length,
      loot: spoils.loot.map((l) => l.kind),
      stars: spoils.stars.filter((s) => s.done).length,
    };
  };

  const setScore = (n: number): void => {
    gradeValue.textContent = String(n);
  };
  const showStar = (li: HTMLElement): void => {
    li.dataset.shown = 'true';
  };
  const showItem = (li: HTMLElement): void => {
    li.dataset.shown = 'true';
    if (typeof li.scrollIntoView === 'function') li.scrollIntoView({ block: 'nearest' });
  };

  const finish = (): void => {
    if (done) return;
    done = true;
    root.dataset.state = 'done';
    skipBtn.hidden = true;
    publish();
    actions.querySelector<HTMLButtonElement>('button')?.focus();
  };

  function skip(): void {
    if (done) return;
    for (const cancel of pending.splice(0)) cancel();
    root.dataset.skipped = 'true';
    setScore(spoils.score);
    for (const li of stars) li.dataset.shown = 'true';
    for (const { li } of items) li.dataset.shown = 'true';
    list.scrollTop = 0;
    finish();
  }

  const at = (ms: number, fn: () => void): void => {
    pending.push(schedule(ms, fn));
  };

  options.emit({ kind: 'mission.victory', missionId: spoils.missionId, boss: options.boss === true });
  if (still) {
    skip();
  } else {
    setScore(0);
    const { introMs, scoreMs, scoreSteps, starMs, lootMs } = VICTORY_TIMING;
    for (let i = 1; i <= scoreSteps; i++) at(introMs + (scoreMs * i) / scoreSteps, () => setScore(Math.round((spoils.score * i) / scoreSteps)));
    let clock = introMs + scoreMs;
    spoils.stars.forEach((s, i) => {
      clock += starMs;
      at(clock, () => {
        showStar(stars[i]!);
        if (s.done) options.emit({ kind: 'mission.loot', index: i, item: `star-${s.id}`, rarity: s.fresh ? 'rare' : 'magic' });
      });
    });
    items.forEach(({ li, view }, i) => {
      clock += lootMs;
      at(clock, () => {
        showItem(li);
        options.emit({ kind: 'mission.loot', index: spoils.stars.length + i, item: view.id, rarity: view.rarity });
        publish();
      });
    });
    at(clock + 200, finish);
    skipBtn.focus();
  }
  publish();

  const focusables = (): HTMLElement[] => [...card.querySelectorAll<HTMLElement>('button:not([hidden])')];
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (done) close();
      else skip();
      return;
    }
    if (e.key !== 'Tab') return;
    const list = focusables();
    if (list.length === 0) return;
    const first = list[0]!;
    const last = list[list.length - 1]!;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    } else if (!card.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    }
  };
  skipBtn.addEventListener('click', skip);
  document.addEventListener('keydown', onKey, true);

  const screen: VictoryScreen = {
    root,
    skip,
    isDone: () => done,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      for (const cancel of pending.splice(0)) cancel();
      document.removeEventListener('keydown', onKey, true);
      root.remove();
      if (typeof window !== 'undefined' && window.__GAME_STATE__) delete window.__GAME_STATE__.victory;
      if (opener?.isConnected) opener.focus();
    },
  };
  return screen;
}
