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
      gap: 12px;
      background: var(--sdq-bg-elevated);
      color: var(--sdq-text);
      border: 1px solid var(--sdq-border);
      border-radius: var(--sdq-radius-sm);
      padding: 6px 14px 6px 8px;
      font-family: var(--sdq-font);
      font-size: 12px;
      box-shadow: var(--sdq-shadow);
    }
    .sdq-sim-controls__top,
    .sdq-sim-controls__meters {
      display: contents;
    }
    .sdq-sim-controls__start {
      background: var(--sdq-accent-muted);
      color: var(--sdq-accent);
      border: 1px solid var(--sdq-accent-border);
      border-radius: var(--sdq-radius-sm);
      padding: 6px 14px;
      font-weight: 700;
      cursor: pointer;
      font: inherit;
      touch-action: manipulation;
    }
    .sdq-sim-controls__start[data-running="true"] {
      background: var(--sdq-danger);
      color: var(--g-ink);
      border-color: rgba(0, 0, 0, 0.25);
    }
    .sdq-sim-controls__field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 112px;
    }
    .sdq-sim-controls__field label {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-size: 11px;
      font-weight: 600;
      color: var(--sdq-text-muted);
    }
    .sdq-sim-controls__field label span:last-child {
      color: var(--sdq-text);
      font-variant-numeric: tabular-nums;
    }
    .sdq-sim-controls input[type="range"] {
      width: 100%;
      accent-color: var(--sdq-accent);
    }
    .sdq-sim-controls__hint {
      font-size: 11px;
      color: var(--sdq-text-subtle);
      min-width: 118px;
      max-width: 140px;
      line-height: 1.3;
    }

    @media (min-width: 769px) and (max-width: 1568px) {
      .sdq-sim-controls { gap: 10px; padding: 6px 10px 6px 8px; }
      .sdq-sim-controls__field { min-width: 92px; }
      .sdq-sim-controls__hint { display: none; }
    }

    @media (max-width: 768px) {
      .sdq-sim-controls {
        flex-direction: column;
        align-items: stretch;
        gap: 0;
        width: 100%;
        border-radius: 14px;
        padding: 0;
        background: var(--sdq-bg-elevated);
        border: 1px solid var(--sdq-border-strong);
        color: var(--sdq-text);
        box-shadow: 0 8px 28px rgba(0, 0, 0, 0.45);
        overflow: hidden;
      }
      .sdq-sim-controls__top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 12px;
        background: var(--sdq-bg-surface);
        border-bottom: 1px solid var(--sdq-border);
      }
      .sdq-sim-controls__meters {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 10px 12px 12px;
      }
      .sdq-sim-controls__start {
        flex-shrink: 0;
        min-height: 40px;
        min-width: 84px;
        border-radius: var(--sdq-radius);
        font-size: 12px;
        letter-spacing: 0.04em;
      }
      .sdq-sim-controls__field {
        min-width: 0;
        gap: 4px;
      }
      .sdq-sim-controls__field label {
        font-size: 9px;
        letter-spacing: 0;
        color: var(--sdq-text-muted);
      }
      .sdq-sim-controls__field label span:last-child {
        color: var(--sdq-accent);
        font-weight: 700;
      }
      .sdq-sim-controls input[type="range"] {
        min-height: 24px;
        accent-color: var(--sdq-accent);
      }
      .sdq-sim-controls__hint {
        display: block;
        flex: 1;
        min-width: 0;
        max-width: none;
        font-size: 10px;
        line-height: 1.3;
        color: var(--sdq-text-muted);
        text-align: right;
      }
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
    rw.valueEl.textContent = tReplace('sim.readPct', { n: s.readRatio });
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
