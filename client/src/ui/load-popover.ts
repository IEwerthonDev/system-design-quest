import { formatMillions, type SimulationSettings } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { getLocale } from '../i18n/locale';
import { MQ } from './breakpoints';

export interface LoadPopoverOptions {
  getSettings(): SimulationSettings;
  /** Opens the Carga tab, the one place that shows or edits the load (C4). */
  onMore?(): void;
  /** In a mission the load is the mission's: the button reads "Carga da missão" and shows its RPS. */
  missionRps?: () => number | null;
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
    @media ${MQ.touch} { .sdq-load:not([data-mission="true"]) { display: none; } }
    @container cvdock (max-width: 760px) { .sdq-load:not([data-mission="true"]) { display: none; } }
  `;
  document.head.append(style);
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
  btn.append(btnLabel, btnValue);
  root.append(btn);
  host.append(root);

  const sync = (): void => {
    const missionRps = opts.missionRps?.() ?? null;
    root.dataset.mission = String(missionRps != null);
    if (missionRps != null) {
      btnLabel.textContent = t('load.chip');
      btnValue.textContent = fmtRps(missionRps);
      btn.setAttribute('aria-label', tReplace('load.chipAria', { rps: btnValue.textContent }));
      return;
    }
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
