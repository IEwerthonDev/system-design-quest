import type { SimulationSettings } from '@sdq/shared';
import { LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import {
  DEFAULT_SIMULATION,
  hasAbsoluteWorkload,
  resolveIngressRps,
  trafficTierForRps,
} from '@sdq/shared';

export interface SimControls {
  root: HTMLElement;
  sync(settings: SimulationSettings): void;
  destroy(): void;
}

export interface MountSimControlsOptions {
  onChange(partial: Partial<SimulationSettings>): void;
  getSettings(): SimulationSettings;
}

function injectStyles(): void {
  if (document.getElementById('sdq-sim-controls-styles')) {
    return;
  }
  const style = document.createElement('style');
  style.id = 'sdq-sim-controls-styles';
  style.textContent = `
    .sdq-sim-controls {
      display: flex;
      align-items: center;
      gap: 14px;
      min-width: 0;
      color: var(--g-bone);
      font: 400 14px/1.3 var(--g-font-body);
    }
    .sdq-sim-controls__top,
    .sdq-sim-controls__meters {
      display: contents;
    }
    .sdq-sim-controls__start {
      flex: none;
      min-height: var(--g-touch);
      min-width: 84px;
      padding: 0 12px;
      background: var(--g-stone);
      color: var(--g-bone);
      border: 1px solid var(--g-line-rune);
      border-radius: var(--g-r-ctl);
      font: 700 15px/1 var(--g-font-body);
      cursor: pointer;
      touch-action: manipulation;
      transition: background-color 0.15s var(--g-ease), border-color 0.15s var(--g-ease);
    }
    .sdq-sim-controls__start:hover {
      border-color: var(--g-arcane-hi);
      background: var(--g-stone-hi);
    }
    .sdq-sim-controls__start[data-running="true"] {
      background: var(--g-hot);
      color: var(--g-ink);
      border-color: var(--g-hot);
    }
    .sdq-sim-controls__field {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 96px;
      flex: 1 1 130px;
      max-width: 180px;
    }
    .sdq-sim-controls__field:first-of-type { flex: 0 1 90px; min-width: 76px; }
    .sdq-sim-controls__field:last-of-type { min-width: 130px; }
    .sdq-sim-controls__field label {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font: 500 13px/1.2 var(--g-font-body);
      color: var(--g-dust);
      white-space: nowrap;
    }
    .sdq-sim-controls__field label span:last-child {
      color: var(--g-bone);
      font: 600 12px/1.2 var(--g-font-mono);
      font-variant-numeric: tabular-nums;
    }
    .sdq-sim-controls input[type="range"] {
      width: 100%;
      min-height: 24px;
      margin: 0;
      accent-color: var(--g-arcane);
    }
    .sdq-sim-controls__hint {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }
    @media (max-width: 900px) {
      .sdq-sim-controls { gap: 4px 10px; width: 100%; flex-wrap: wrap; }
      .sdq-sim-controls__field:first-of-type { display: none; }
      .sdq-sim-controls__field { min-width: 0; max-width: none; flex: 1 1 calc(100% - 100px); flex-direction: row; align-items: center; gap: 8px; }
      .sdq-sim-controls__field:last-of-type { flex-basis: 100%; }
      .sdq-sim-controls__field label { flex-direction: column; gap: 0; min-width: 96px; }
      .sdq-sim-controls input[type="range"] { min-height: 36px; }
    }
  `;
  document.head.append(style);
}

export function formatRps(rps: number): string {
  if (rps >= 1000) {
    const k = rps / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}k RPS`;
  }
  return `${Math.round(rps)} RPS`;
}

export function mountSimControls(
  container: HTMLElement,
  options: MountSimControlsOptions,
): SimControls {
  injectStyles();
  const root = document.createElement('div');
  root.className = 'sdq-sim-controls';
  root.setAttribute('data-testid', 'sim-controls');

  const top = document.createElement('div');
  top.className = 'sdq-sim-controls__top';

  const meters = document.createElement('div');
  meters.className = 'sdq-sim-controls__meters';

  const start = document.createElement('button');
  start.type = 'button';
  start.className = 'sdq-sim-controls__start';
  start.setAttribute('data-testid', 'sim-start');

  const makeSlider = (
    key: 'speed' | 'traffic' | 'readRatio',
    labelKey: string,
    min: number,
    max: number,
    testId: string,
  ): { field: HTMLElement; input: HTMLInputElement; valueEl: HTMLElement } => {
    const field = document.createElement('div');
    field.className = 'sdq-sim-controls__field';
    const lab = document.createElement('label');
    const name = document.createElement('span');
    name.dataset.labelKey = labelKey;
    const valueEl = document.createElement('span');
    lab.append(name, valueEl);
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.setAttribute('data-testid', testId);
    input.addEventListener('input', () => {
      const v = Number(input.value);
      options.onChange({ [key]: v });
      sync(options.getSettings());
    });
    field.append(lab, input);
    return { field, input, valueEl };
  };

  const speed = makeSlider('speed', 'sim.speed', 1, 5, 'sim-speed');
  const traffic = makeSlider('traffic', 'sim.traffic', 1, 5, 'sim-traffic');
  const rw = makeSlider('readRatio', 'sim.readRatio', 0, 100, 'sim-read-ratio');
  const hint = document.createElement('div');
  hint.className = 'sdq-sim-controls__hint';
  hint.setAttribute('data-testid', 'sim-rw-hint');

  start.addEventListener('click', () => {
    const current = options.getSettings();
    options.onChange({ running: !current.running });
    sync(options.getSettings());
  });

  top.append(start, hint);
  meters.append(speed.field, traffic.field, rw.field);
  root.append(top, meters);
  container.append(root);

  const sync = (settings: SimulationSettings): void => {
    const s = { ...DEFAULT_SIMULATION, ...settings };
    start.dataset.running = String(s.running);
    start.textContent = t(s.running ? 'sim.stop' : 'sim.start');
    for (const slider of [speed, traffic, rw]) {
      const name = slider.field.querySelector<HTMLElement>('[data-label-key]');
      if (name?.dataset.labelKey) {
        name.textContent = t(name.dataset.labelKey);
        slider.input.setAttribute('aria-label', name.textContent);
      }
    }
    speed.input.value = String(s.speed);
    speed.valueEl.textContent = `${s.speed}x`;
    const ingress = resolveIngressRps(s);
    traffic.input.value = String(hasAbsoluteWorkload(s) ? trafficTierForRps(ingress) : s.traffic);
    traffic.valueEl.textContent = formatRps(ingress);
    rw.input.value = String(s.readRatio);
    rw.valueEl.textContent = tReplace('sim.readPct', { n: s.readRatio, w: 100 - s.readRatio });
    rw.input.setAttribute('aria-valuetext', rw.valueEl.textContent);
    if (s.readRatio >= 70) {
      hint.textContent = tReplace('sim.hint.readHeavy', { n: 100 - s.readRatio });
    } else if (s.readRatio <= 30) {
      hint.textContent = tReplace('sim.hint.writeHeavy', { n: s.readRatio });
    } else {
      hint.textContent = tReplace('sim.hint.balanced', { n: 100 - s.readRatio });
    }
  };

  sync(options.getSettings());

  const onLocaleChange = (): void => {
    if (!root.isConnected) {
      window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
      return;
    }
    sync(options.getSettings());
  };
  window.addEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);

  return {
    root,
    sync,
    destroy: () => {
      window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
      root.remove();
    },
  };
}
