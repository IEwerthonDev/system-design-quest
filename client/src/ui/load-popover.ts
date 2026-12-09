import { formatMillions, heldInPhase, type SimulationSettings } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { getLocale } from '../i18n/locale';
import { MQ } from './breakpoints';

export interface LoadPopoverOptions {
  getSettings(): SimulationSettings;
  /** Opens the Carga tab, the one place that shows or edits the load (C4). */
  onMore?(): void;
  /** In a mission the load is the mission's: the button reads "Carga da missão" and shows its RPS. */
  missionRps?: () => number | null;
  /**
   * Game HUD (AD-114): how much of the horde the drawing holds, as the capacity factor at the mission load
   * (1 = all of it). null while there is nothing to measure.
   */
  missionHeld?: () => number | null;
  /** Traffic over the mission load right now (the boss phase, AD-117); 1 outside a fight. */
  missionMultiplier?: () => number;
}

export interface LoadPopover {
  root: HTMLElement;
  sync(): void;
  isOpen(): boolean;
  close(): void;
  destroy(): void;
}

function injectStyles(): void {
  if (document.getElementById('sdq-load-popover-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-load-popover-styles';
  style.textContent = `
    .sdq-load { position: relative; flex: none; }
    .sdq-load__btn { min-height: var(--g-touch); padding: 0 12px; display: inline-flex; align-items: baseline; gap: 8px; background: none; border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); color: var(--g-bone); font: 700 15px var(--g-font-body); cursor: pointer; white-space: nowrap; }
    .sdq-load__btn:hover { border-color: var(--g-arcane-hi); background: var(--g-stone); }
    .sdq-load__btn b { font: 600 14px var(--g-font-mono); color: var(--g-ash); }
    .sdq-load[data-mission="true"] { max-width: 100%; }
    .sdq-load[data-mission="true"] .sdq-load__btn { max-width: 100%; box-sizing: border-box; align-items: center; flex-wrap: wrap; column-gap: 8px; row-gap: 0; white-space: normal; text-align: left; border-color: var(--g-line-gold, var(--g-line-rune)); }
    .sdq-load__life { flex-basis: 100%; display: flex; align-items: center; gap: 8px; margin: 2px 0 6px; font: 600 12px var(--g-font-mono); color: var(--g-ash); font-variant-numeric: tabular-nums; }
    .sdq-load__bar { position: relative; flex: 1 1 auto; min-width: 72px; height: 8px; border-radius: 999px; background: var(--g-stone); box-shadow: inset 0 0 0 1px var(--g-line-rune); overflow: hidden; }
    .sdq-load__fill { position: absolute; inset: 0 auto 0 0; width: 0; border-radius: inherit; background: var(--g-warn); transition: width 400ms ease-out, background-color 400ms; }
    .sdq-load__life[data-state="low"] .sdq-load__fill { background: var(--g-hot); }
    .sdq-load__life[data-state="ok"] .sdq-load__fill { background: var(--g-ok); }
    .sdq-load__life[data-state="low"] { color: var(--g-hot); }
    .sdq-load__life[data-state="ok"] { color: var(--g-ok); }
    .sdq-load__life[hidden] { display: none; }
    .sdq-load__pct { display: none; }
    .sdq-load__life { flex-wrap: wrap; row-gap: 4px; }
    .sdq-load__say { white-space: nowrap; }
    @media (prefers-reduced-motion: reduce) { .sdq-load__fill { transition: none; } }
    @media ${MQ.touch} { .sdq-load:not([data-mission="true"]) { display: none; } }
    @container cvdock (max-width: 760px) { .sdq-load:not([data-mission="true"]) { display: none; } }
  `;
  document.head.append(style);
}

function fmtMultiplier(multiplier: number): string {
  return `×${new Intl.NumberFormat(getLocale() === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: 1 }).format(multiplier)}`;
}

function fmtRps(rps: number): string {
  if (rps >= 1_000_000) return `${formatMillions(rps, getLocale())} RPS`;
  return `${new Intl.NumberFormat(getLocale() === 'en' ? 'en-US' : 'pt-BR').format(Math.round(rps))} RPS`;
}

/**
 * "Carga" in the simulation dock: one button into the Carga tab (C4). In a mission it is the read-only
 * mission load; in the free lab it shows the read/write split and opens the full form.
 */
export function mountLoadPopover(host: HTMLElement, opts: LoadPopoverOptions): LoadPopover {
  injectStyles();
  const root = document.createElement('div');
  root.className = 'sdq-load';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sdq-load__btn';
  btn.setAttribute('data-testid', 'dock-load');
  const btnLabel = document.createElement('span');
  const btnValue = document.createElement('b');
  const life = document.createElement('span');
  life.className = 'sdq-load__life';
  life.setAttribute('data-testid', 'horde-life');
  life.hidden = true;
  const bar = document.createElement('span');
  bar.className = 'sdq-load__bar';
  bar.setAttribute('aria-hidden', 'true');
  const fill = document.createElement('span');
  fill.className = 'sdq-load__fill';
  bar.append(fill);
  const lifeText = document.createElement('span');
  lifeText.className = 'sdq-load__say';
  const lifePct = document.createElement('span');
  lifePct.className = 'sdq-load__pct';
  lifePct.setAttribute('aria-hidden', 'true');
  life.append(bar, lifeText, lifePct);
  btn.append(btnLabel, btnValue, life);
  root.append(btn);
  host.append(root);

  const sync = (): void => {
    const missionRps = opts.missionRps?.() ?? null;
    root.dataset.mission = String(missionRps != null);
    if (missionRps != null) {
      const multiplier = opts.missionMultiplier?.() ?? 1;
      btnLabel.textContent = t('load.chip');
      btnValue.textContent = multiplier === 1 ? fmtRps(missionRps) : `${fmtRps(missionRps * multiplier)} · ${fmtMultiplier(multiplier)}`;
      const held = heldInPhase(opts.missionHeld?.() ?? null, multiplier);
      let aria = tReplace('load.chipAria', { rps: btnValue.textContent });
      if (held == null) {
        life.hidden = true;
      } else {
        const share = Math.max(0, Math.min(1, held));
        const pct = Math.round(share * 100);
        life.hidden = false;
        life.dataset.state = share >= 1 ? 'ok' : share < 0.5 ? 'low' : 'mid';
        fill.style.width = `${pct}%`;
        lifeText.textContent = share >= 1 ? t('hud.holdsAll') : tReplace('hud.holds', { pct });
        lifePct.textContent = tReplace('hud.holds.short', { pct });
        aria = `${aria}. ${share >= 1 ? t('hud.holdsAll') : tReplace('hud.holdsAria', { held: fmtRps(missionRps * multiplier * share), pct })}`;
      }
      btn.setAttribute('aria-label', aria);
      return;
    }
    life.hidden = true;
    const s = opts.getSettings();
    btnLabel.textContent = t('canvas.load');
    btnValue.textContent = `${s.readRatio}/${100 - s.readRatio}`;
    btn.removeAttribute('aria-label');
  };
  btn.addEventListener('click', () => opts.onMore?.());
  sync();
  return {
    root,
    sync,
    isOpen: () => false,
    close: () => undefined,
    destroy() {
      root.remove();
    },
  };
}
