import type { RunState } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import type { RogueController, RogueStart } from '../rogue/rogue-controller';
import { replayStartOf } from '../rogue/rogue-start';
import { loadNickname } from '../storage/nickname';
import { renderRogueEnd, type RogueEndDeps } from './rogue-end';
import { MQ } from './breakpoints';
import { boonLabel, boonText, curseEffect, curseLabel, fmtInt, rewardText, tierText, verdictShort } from './rogue-format';
import { lastWaveText } from './rogue-panel';

/**
 * Plug points for the screens between waves (T19 Encruzilhada, T29 Bênção, T21 fim). The session mounts the
 * screen that matches `controller.status()` into `host` and destroys it when the status changes. The defaults
 * below are plain accessible placeholders so a whole run can be played; replace them in `ROGUE_SCREENS`.
 */
export interface RogueScreen {
  destroy(): void;
}

export interface RogueScreenContext {
  controller: RogueController;
  /** Starts another run (end screen). */
  restart(start: RogueStart): void;
  /** Back to the mission board (end screen). */
  exit(): void;
}

export interface RogueScreens {
  crossroads(host: HTMLElement, ctx: RogueScreenContext): RogueScreen;
  blessing(host: HTMLElement, ctx: RogueScreenContext): RogueScreen;
  end(host: HTMLElement, ctx: RogueScreenContext): RogueScreen;
}

function injectStyles(): void {
  if (document.getElementById('sdq-rogue-screen-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-rogue-screen-styles';
  style.textContent = `
    .sdq-rogue-screen { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: max(16px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom)); background: rgba(10, 8, 16, 0.86); }
    .sdq-rogue-screen__card { width: min(880px, 100%); max-height: 100%; box-sizing: border-box; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; background: var(--g-crypt); border: 1px solid var(--g-line-rune); border-radius: var(--g-r-panel); color: var(--g-bone); font: 15px/1.45 var(--g-font-body); box-shadow: var(--g-float); }
    .sdq-rogue-screen__head { padding: 20px 20px 8px; display: grid; gap: 6px; }
    .sdq-rogue-screen__head h2 { margin: 0; font: 700 24px/1.2 var(--g-font-display, var(--g-font-body)); }
    .sdq-rogue-screen__head h2:focus { outline: none; }
    .sdq-rogue-screen__head p { margin: 0; color: var(--g-ash); }
    .sdq-rogue-screen__last { font-size: 14px; color: var(--g-dust); }
    .sdq-rogue-screen__body { overflow: auto; padding: 8px 20px 16px; }
    .sdq-rogue-screen__cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
    .sdq-rogue-card { display: grid; gap: 6px; align-content: start; padding: 14px; min-height: 44px; background: var(--g-stone); border: 1px solid var(--g-line-iron); border-radius: var(--g-r-panel); cursor: pointer; text-align: left; color: inherit; font: inherit; }
    .sdq-rogue-card:hover { border-color: var(--g-arcane-hi); }
    .sdq-rogue-card:focus-visible { outline: 2px solid transparent; box-shadow: var(--g-focus); }
    .sdq-rogue-card[aria-checked="true"] { border-color: var(--g-parchment); background: var(--g-stone-hi); }
    .sdq-rogue-card b { font-size: 16px; }
    .sdq-rogue-card__meta { font-size: 13px; color: var(--g-dust); }
    .sdq-rogue-card p { margin: 0; font-size: 14px; color: var(--g-ash); }
    .sdq-rogue-card__reward { color: var(--g-bone) !important; }
    .sdq-rogue-screen__foot { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; padding: 12px 20px calc(12px + env(safe-area-inset-bottom, 0px)); border-top: 1px solid var(--g-line-iron); }
    .sdq-rogue-screen__foot button { min-height: 44px; padding: 0 18px; border-radius: var(--g-r-ctl); border: 1px solid var(--g-line-rune); background: none; color: var(--g-bone); font: 700 15px var(--g-font-body); cursor: pointer; }
    .sdq-rogue-screen__foot button:hover:not(:disabled) { border-color: var(--g-ash); }
    .sdq-rogue-screen__foot button:disabled { opacity: 0.55; cursor: not-allowed; }
    .sdq-rogue-screen__foot .sdq-rogue-screen__primary { background: var(--g-parchment); border-color: var(--g-parchment); color: var(--g-ink); }
    @media ${MQ.touch} {
      .sdq-rogue-screen { padding: 0; place-items: stretch; }
      .sdq-rogue-screen__card { width: 100%; height: 100%; border-radius: 0; border: 0; }
      .sdq-rogue-screen__cards { grid-template-columns: 1fr; }
      .sdq-rogue-screen__foot button { flex: 1 1 auto; }
    }
  `;
  document.head.append(style);
}

interface ScreenShell {
  root: HTMLElement;
  body: HTMLElement;
  foot: HTMLElement;
}

function shell(host: HTMLElement, testId: string, title: string, lead: string, state: RunState): ScreenShell {
  injectStyles();
  const root = document.createElement('div');
  root.className = 'sdq-rogue-screen';
  root.setAttribute('data-testid', testId);
  const card = document.createElement('div');
  card.className = 'sdq-rogue-screen__card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  const head = document.createElement('header');
  head.className = 'sdq-rogue-screen__head';
  const h = document.createElement('h2');
  h.id = `${testId}-title`;
  h.tabIndex = -1;
  h.textContent = title;
  card.setAttribute('aria-labelledby', h.id);
  head.append(h);
  const last = lastWaveText(state);
  if (last) {
    const p = document.createElement('p');
    p.className = 'sdq-rogue-screen__last';
    p.textContent = last;
    head.append(p);
  }
  if (lead) {
    const p = document.createElement('p');
    p.textContent = lead;
    head.append(p);
  }
  const body = document.createElement('div');
  body.className = 'sdq-rogue-screen__body';
  const foot = document.createElement('footer');
  foot.className = 'sdq-rogue-screen__foot';
  card.append(head, body, foot);
  root.append(card);
  root.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
    }
  });
  host.append(root);
  h.focus();
  return { root, body, foot };
}

function button(label: string, testId: string, onClick: () => void, primary = false): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.setAttribute('data-testid', testId);
  if (primary) b.className = 'sdq-rogue-screen__primary';
  b.addEventListener('click', onClick);
  return b;
}

/** Cards as a radiogroup (RG-12.1): arrows move and pick, the main action confirms. */
function radioCards(container: HTMLElement, label: string, items: { title: string; lines: string[]; testId: string }[], onPick: (index: number) => void): void {
  const group = document.createElement('div');
  group.className = 'sdq-rogue-screen__cards';
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', label);
  const cards = items.map((item, i) => {
    const card = document.createElement('div');
    card.className = 'sdq-rogue-card';
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', 'false');
    card.setAttribute('data-testid', item.testId);
    card.tabIndex = i === 0 ? 0 : -1;
    const b = document.createElement('b');
    b.id = `${item.testId}-name`;
    b.textContent = item.title;
    const desc = document.createElement('div');
    desc.id = `${item.testId}-desc`;
    for (const [j, line] of item.lines.entries()) {
      const p = document.createElement('p');
      if (j === 0) p.className = 'sdq-rogue-card__reward';
      p.textContent = line;
      desc.append(p);
    }
    card.setAttribute('aria-labelledby', b.id);
    card.setAttribute('aria-describedby', desc.id);
    card.append(b, desc);
    return card;
  });
  const pick = (i: number, focus: boolean): void => {
    cards.forEach((c, j) => {
      c.setAttribute('aria-checked', String(j === i));
      c.tabIndex = j === i ? 0 : -1;
    });
    if (focus) cards[i]?.focus();
    onPick(i);
  };
  cards.forEach((card, i) => {
    card.addEventListener('click', () => pick(i, false));
    card.addEventListener('keydown', (ev) => {
      const n = cards.length;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        pick((i + 1) % n, true);
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        pick((i - 1 + n) % n, true);
      } else if (ev.key === ' ' || ev.key === 'Enter') {
        ev.preventDefault();
        pick(i, false);
      }
    });
  });
  group.append(...cards);
  container.append(group);
}

function crossroads(host: HTMLElement, ctx: RogueScreenContext): RogueScreen {
  const c = ctx.controller;
  const state = c.state();
  const offer = state.offer!;
  const s = shell(host, 'rogue-crossroads', t('rogue.crossroads.title'), t('rogue.crossroads.lead'), state);
  let selected = -1;
  const choose = button(t('rogue.crossroads.choose'), 'rogue-crossroads-choose', () => {
    if (selected >= 0) c.choose(selected);
  }, true);
  choose.disabled = true;
  radioCards(
    s.body,
    t('rogue.crossroads.title'),
    offer.cards.map((card, i) => ({
      title: tReplace('rogue.card.title', { name: curseLabel(card.curseId), tier: tierText(card.tier) }),
      lines: [
        rewardText(card.reward),
        `${tReplace('rogue.card.danger', { n: card.danger })}${card.targetLabel ? ` · ${tReplace('rogue.chip.target', { label: card.targetLabel })}` : ''}`,
        curseEffect(card.curseId),
        tReplace('rogue.card.preview', { verdict: verdictShort(card.preview.outcome, card.preview.damage) }),
      ],
      testId: `rogue-card-${i}`,
    })),
    (i) => {
      selected = i;
      choose.disabled = false;
    },
  );
  const cash = button(tReplace('rogue.crossroads.cashout', { n: fmtInt(state.spoils) }), 'rogue-crossroads-cashout', () => c.cashout());
  const parts: HTMLElement[] = [cash];
  if (state.relics.some((r) => r.relicId === 'fate_die') && state.rerollsUsedThisCycle < 1) {
    parts.push(button(t('rogue.crossroads.reroll'), 'rogue-crossroads-reroll', () => c.reroll()));
  }
  s.foot.append(...parts, choose);
  return { destroy: () => s.root.remove() };
}

function blessing(host: HTMLElement, ctx: RogueScreenContext): RogueScreen {
  const c = ctx.controller;
  const state = c.state();
  const offer = state.boonOffer!;
  const s = shell(host, 'rogue-blessing', t('rogue.blessing.title'), tReplace('rogue.blessing.lead', { n: state.round + 1 }), state);
  let selected = -1;
  const accept = button(t('rogue.blessing.accept'), 'rogue-blessing-accept', () => {
    if (selected >= 0) c.bless(selected);
  }, true);
  accept.disabled = true;
  radioCards(
    s.body,
    t('rogue.blessing.title'),
    offer.cards.map((card, i) => ({
      title: boonLabel(card.boonId),
      lines: [
        boonText(card.boonId),
        ...(card.preview ? [tReplace('rogue.card.preview', { verdict: verdictShort(card.preview.after.outcome, card.preview.after.damage) })] : []),
      ],
      testId: `rogue-boon-${i}`,
    })),
    (i) => {
      selected = i;
      accept.disabled = false;
    },
  );
  const skip = button(tReplace('rogue.blessing.skip', { n: c.rules.boons.skipPointsPerRound * state.round }), 'rogue-blessing-skip', () => c.bless(null));
  s.foot.append(skip, accept);
  return { destroy: () => s.root.remove() };
}

/** End of the run (T21 screen, RG-06.4): "Jogar de novo" replays the same seed and mode, "Quadro" goes back to the board. */
export function rogueEndScreen(deps: RogueEndDeps = {}, nickname: () => string | null = safeNickname): RogueScreens['end'] {
  return (host, ctx) => {
    const state = ctx.controller.state();
    const layer = document.createElement('div');
    layer.className = 'sdq-rogue-end-layer';
    layer.setAttribute('data-testid', 'rogue-end-layer');
    layer.style.cssText = 'position:fixed;inset:0;z-index:60;overflow:auto;overscroll-behavior:contain;background:var(--g-abyss)';
    host.append(layer);
    const handle = renderRogueEnd(
      layer,
      { state, log: ctx.controller.log(), nickname: nickname() },
      { onPlayAgain: () => ctx.restart(replayStartOf(state, deps.now?.() ?? new Date())), onBoard: () => ctx.exit() },
      deps,
    );
    layer.querySelector<HTMLElement>('#sdq-rend-title')?.setAttribute('tabindex', '-1');
    layer.querySelector<HTMLElement>('#sdq-rend-title')?.focus();
    return {
      destroy() {
        handle.destroy();
        layer.remove();
      },
    };
  };
}

function safeNickname(): string | null {
  try {
    return loadNickname();
  } catch {
    return null;
  }
}

/** Screens the session uses; swap an entry to plug the real screen in. */
export const ROGUE_SCREENS: RogueScreens = { crossroads, blessing, end: rogueEndScreen() };
