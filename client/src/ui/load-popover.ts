import type { SimulationSettings } from '@sdq/shared';
import { t } from '../i18n/t';
import { uiIcon } from '../theme/runes';
import { MQ } from './breakpoints';

export interface LoadPopoverOptions {
  getSettings(): SimulationSettings;
  onChange(partial: Partial<SimulationSettings>): void;
  onMore?(): void;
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
    .sdq-load__pop { position: absolute; bottom: calc(100% + 10px); left: 0; z-index: 40; width: 300px; display: grid; gap: 12px; padding: 14px; background: var(--g-crypt); border: 1px solid var(--g-line-rune); border-radius: var(--g-r-panel); box-shadow: var(--g-float); }
    .sdq-load__pop[hidden] { display: none; }
    .sdq-load__head { display: flex; align-items: center; justify-content: space-between; }
    .sdq-load__head h3 { margin: 0; font: 700 17px var(--g-font-body); }
    .sdq-load__x { width: var(--g-touch); height: var(--g-touch); display: grid; place-items: center; background: none; border: 0; color: var(--g-ash); cursor: pointer; }
    .sdq-load__x svg { width: 18px; height: 18px; }
    .sdq-load__pop label { display: grid; gap: 6px; font: 500 14px var(--g-font-body); color: var(--g-ash); }
    .sdq-load__pop input[type="number"] { min-height: var(--g-touch); padding: 0 10px; background: var(--g-stone); color: var(--g-bone); border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); font: 500 15px var(--g-font-mono); }
    .sdq-load__pop input[type="range"] { width: 100%; min-height: var(--g-touch); accent-color: var(--g-arcane); }
    .sdq-load__split { display: flex; justify-content: space-between; font: 600 13px var(--g-font-mono); color: var(--g-bone); }
    .sdq-load__help { font: 400 13px var(--g-font-body); color: var(--g-dust); }
    .sdq-load__pop input::placeholder { color: var(--g-dust); font-weight: 400; }
    .sdq-load__more { justify-self: start; min-height: var(--g-touch); background: none; border: 0; padding: 0; color: var(--g-arcane); text-decoration: underline; text-underline-offset: 3px; font: 500 14px var(--g-font-body); cursor: pointer; }
    @media ${MQ.touch} { .sdq-load { display: none; } }
    @container cvdock (max-width: 760px) { .sdq-load { display: none; } }
  `;
  document.head.append(style);
}

/** "Carga" in the simulation dock (DESIGN §B.4): read/write split, users and SLO in a popover. */
export function mountLoadPopover(host: HTMLElement, opts: LoadPopoverOptions): LoadPopover {
  injectStyles();
  const root = document.createElement('div');
  root.className = 'sdq-load';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sdq-load__btn';
  btn.setAttribute('data-testid', 'dock-load');
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-haspopup', 'dialog');
  const btnLabel = document.createElement('span');
  const btnValue = document.createElement('b');
  btn.append(btnLabel, btnValue);
  const pop = document.createElement('div');
  pop.className = 'sdq-load__pop';
  pop.id = 'sdq-load-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('data-testid', 'dock-load-popover');
  pop.hidden = true;
  btn.setAttribute('aria-controls', pop.id);
  const head = document.createElement('div');
  head.className = 'sdq-load__head';
  const h3 = document.createElement('h3');
  h3.id = 'sdq-load-title';
  pop.setAttribute('aria-labelledby', h3.id);
  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'sdq-load__x';
  x.append(uiIcon('close'));
  head.append(h3, x);

  const readsLabel = document.createElement('label');
  const readsText = document.createElement('span');
  const range = document.createElement('input');
  range.type = 'range';
  range.min = '0';
  range.max = '100';
  range.step = '5';
  range.setAttribute('data-testid', 'dock-load-reads');
  const split = document.createElement('span');
  split.className = 'sdq-load__split';
  readsLabel.append(readsText, range, split);

  const usersLabel = document.createElement('label');
  const usersText = document.createElement('span');
  const users = document.createElement('input');
  users.type = 'number';
  users.min = '0';
  users.step = '1000';
  users.setAttribute('data-testid', 'dock-load-users');
  const usersHelp = document.createElement('small');
  usersHelp.className = 'sdq-load__help';
  usersHelp.id = 'sdq-load-users-help';
  usersHelp.setAttribute('data-testid', 'dock-load-users-help');
  users.setAttribute('aria-describedby', usersHelp.id);
  usersLabel.append(usersText, users, usersHelp);

  const sloLabel = document.createElement('label');
  const sloText = document.createElement('span');
  const slo = document.createElement('input');
  slo.type = 'number';
  slo.min = '90';
  slo.max = '99.999';
  slo.step = '0.1';
  slo.setAttribute('data-testid', 'dock-load-slo');
  sloLabel.append(sloText, slo);

  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'sdq-load__more';
  more.setAttribute('data-testid', 'dock-load-more');
  more.hidden = !opts.onMore;
  pop.append(head, readsLabel, usersLabel, sloLabel, more);
  root.append(btn, pop);
  host.append(root);

  const sync = (): void => {
    const s = opts.getSettings();
    btnLabel.textContent = t('canvas.load');
    btnValue.textContent = `${s.readRatio}/${100 - s.readRatio}`;
    h3.textContent = t('canvas.loadTitle');
    x.setAttribute('aria-label', t('canvas.loadClose'));
    readsText.textContent = t('canvas.loadReads');
    usersText.textContent = t('canvas.loadUsers');
    users.placeholder = t('canvas.loadUsersPlaceholder');
    usersHelp.textContent = t('canvas.loadUsersHelp');
    sloText.textContent = t('canvas.loadSlo');
    more.textContent = t('canvas.loadMore');
    if (document.activeElement !== range) range.value = String(s.readRatio);
    split.textContent = `${s.readRatio}% / ${100 - s.readRatio}%`;
    if (document.activeElement !== users) users.value = s.concurrentUsers != null ? String(s.concurrentUsers) : '';
    if (document.activeElement !== slo) slo.value = String(s.targetAvailability ?? 99.9);
  };
  const setOpen = (open: boolean): void => {
    pop.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open) {
      sync();
      range.focus();
    }
  };
  btn.addEventListener('click', () => setOpen(pop.hidden));
  x.addEventListener('click', () => {
    setOpen(false);
    btn.focus();
  });
  range.addEventListener('input', () => {
    opts.onChange({ readRatio: Number(range.value) });
    sync();
  });
  users.addEventListener('change', () => {
    const v = Number(users.value);
    if (Number.isFinite(v) && v >= 0) opts.onChange({ concurrentUsers: Math.round(v) });
  });
  slo.addEventListener('change', () => {
    const v = Number(slo.value);
    if (Number.isFinite(v) && v >= 90 && v < 100) opts.onChange({ targetAvailability: v });
  });
  more.addEventListener('click', () => {
    setOpen(false);
    opts.onMore?.();
  });
  const onDoc = (ev: MouseEvent): void => {
    if (!pop.hidden && !root.contains(ev.target as Node)) setOpen(false);
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape' && !pop.hidden) {
      ev.preventDefault();
      ev.stopPropagation();
      setOpen(false);
      btn.focus();
    }
  };
  document.addEventListener('click', onDoc);
  document.addEventListener('keydown', onKey, true);
  sync();
  return {
    root,
    sync,
    isOpen: () => !pop.hidden,
    close: () => setOpen(false),
    destroy() {
      document.removeEventListener('click', onDoc);
      document.removeEventListener('keydown', onKey, true);
      root.remove();
    },
  };
}
