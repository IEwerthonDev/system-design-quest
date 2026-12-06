import type { SimulationSettings } from '@sdq/shared';
import { MQ } from './breakpoints';
import { LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { getLocale } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { uiIcon } from '../theme/runes';
import {
  DEFAULT_SIMULATION,
  formatMillions,
  resolveIngressRps,
  rpsToTrafficPosition,
  stepTrafficMark,
  TRAFFIC_MARKS_RPS,
  TRAFFIC_SLIDER_STEPS,
  trafficPositionToRps,
  type Locale,
} from '@sdq/shared';

export interface SimControls {
  root: HTMLElement;
  sync(settings: SimulationSettings): void;
  /** Simulated seconds since the last Simular (speed × wall time); 0 when stopped. */
  getSimSeconds(): number;
  destroy(): void;
}

/** Ticks once per wall-clock second while the simulation runs; injectable for tests. */
export type SimTicker = (onTick: () => void) => () => void;

export interface MountSimControlsOptions {
  onChange(partial: Partial<SimulationSettings>): void;
  getSettings(): SimulationSettings;
  ticker?: SimTicker;
  /** Mission (C4): the load is the mission's, so traffic and read/write leave the dock; speed and Simular stay. */
  isLoadLocked?: () => boolean;
}

export const SPEED_STEPS = [1, 2, 5] as const;

export function formatSimClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `T+${mm}:${ss}`;
}

/** "1.000" / "1,000" → 1000; anything without digits → null. */
export function parseRpsInput(raw: string): number | null {
  const digits = raw.replace(/[^0-9]/g, '');
  if (!digits) return null;
  const n = Number(digits);
  return n > 0 ? n : null;
}

/** ↑/↓ in the RPS field: the next mark (1k · 10k · 100k · 1M) above/below the current value. */
export function stepRpsTier(current: number, direction: 1 | -1): number {
  return stepTrafficMark(current, direction);
}

const defaultTicker: SimTicker = (onTick) => {
  const id = setInterval(onTick, 1000);
  return () => clearInterval(id);
};

function injectStyles(): void {
  if (document.getElementById('sdq-sim-controls-styles')) {
    return;
  }
  const style = document.createElement('style');
  style.id = 'sdq-sim-controls-styles';
  style.textContent = `
    .sdq-sim-controls [hidden] { display: none !important; }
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
    .sdq-sim-controls__field--rw { min-width: 130px; }
    .sdq-sim-controls__rps {
      display: flex;
      flex-direction: column;
      gap: 2px;
      flex: none;
    }
    .sdq-sim-controls__rps label { font: 500 12px/1.2 var(--g-font-body); color: var(--g-dust); white-space: nowrap; }
    .sdq-sim-controls__rpsbox {
      display: inline-flex;
      align-items: baseline;
      gap: 6px;
      height: 36px;
      padding: 0 10px;
      background: var(--g-abyss);
      border: 1px solid var(--g-line-rune);
      border-radius: var(--g-r-ctl);
    }
    .sdq-sim-controls__rpsbox:focus-within { box-shadow: var(--g-focus); }
    .sdq-sim-controls__rpsbox input {
      width: 78px;
      height: 100%;
      padding: 0;
      background: none;
      border: 0;
      outline: none;
      color: var(--g-bone);
      text-align: right;
      font: 600 15px var(--g-font-mono);
      font-variant-numeric: tabular-nums;
    }
    .sdq-sim-controls__rpsbox span { font: 500 12px var(--g-font-mono); color: var(--g-dust); }
    .sdq-sim-controls__clock {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 2px;
      white-space: nowrap;
    }
    .sdq-sim-controls__clock span:first-child { font: 500 12px/1.2 var(--g-font-body); color: var(--g-dust); }
    .sdq-sim-controls__clock b { font: 600 15px/1.2 var(--g-font-mono); color: var(--g-ash); font-variant-numeric: tabular-nums; }
    .sdq-sim-controls__clock[data-running="true"] b { color: var(--g-bone); }
    .sdq-sim-controls__speed {
      display: inline-flex;
      flex: none;
      border: 1px solid var(--g-line-rune);
      border-radius: var(--g-r-ctl);
      overflow: hidden;
    }
    .sdq-sim-controls__speed button {
      min-width: 36px;
      height: 36px;
      padding: 0 8px;
      background: var(--g-stone);
      border: 0;
      border-left: 1px solid var(--g-line-iron);
      color: var(--g-ash);
      font: 600 13px var(--g-font-mono);
      cursor: pointer;
    }
    .sdq-sim-controls__speed button:first-child { border-left: 0; }
    .sdq-sim-controls__speed button:hover { color: var(--g-bone); background: var(--g-stone-hi); }
    .sdq-sim-controls__speed button[aria-pressed="true"] { background: var(--g-arcane-night); color: var(--g-bone); box-shadow: inset 0 0 0 1px var(--g-arcane); }
    .sdq-sim-controls__start svg { width: 16px; height: 16px; flex: none; }
    .sdq-sim-controls__start { display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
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
    .sdq-sim-controls__step { display: none; }
    @media ${MQ.portrait} {
      .sdq-sim-controls { gap: 4px 10px; width: 100%; flex-wrap: wrap; }
      .sdq-sim-controls__rps, .sdq-sim-controls__clock, .sdq-sim-controls__speed { display: none; }
      .sdq-sim-controls__start svg { display: none; }
      .sdq-sim-controls__field { min-width: 0; max-width: none; flex: 1 1 calc(100% - 100px); flex-direction: row; align-items: center; gap: 8px; }
      .sdq-sim-controls__field--rw { flex-basis: 100%; }
      .sdq-sim-controls__field label { flex-direction: column; gap: 0; min-width: 96px; }
      .sdq-sim-controls input[type="range"] { min-height: 36px; }
    }
  `;
  document.head.append(style);
}

export function formatRps(rps: number, locale: Locale = getLocale()): string {
  if (rps >= 1_000_000) return `${formatMillions(rps, locale)} RPS`;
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
    key: 'traffic' | 'readRatio',
    labelKey: string,
    min: number,
    max: number,
    testId: string,
  ): { field: HTMLElement; input: HTMLInputElement; valueEl: HTMLElement } => {
    const field = document.createElement('div');
    field.className = `sdq-sim-controls__field sdq-sim-controls__field--${key === 'traffic' ? 'traffic' : 'rw'}`;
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
      options.onChange(key === 'traffic' ? { rps: trafficPositionToRps(v) } : { [key]: v });
      sync(options.getSettings());
    });
    field.append(lab, input);
    return { field, input, valueEl };
  };

  const rpsWrap = document.createElement('div');
  rpsWrap.className = 'sdq-sim-controls__rps';
  const rpsLabel = document.createElement('label');
  rpsLabel.htmlFor = `sdq-sim-rps-${Math.random().toString(36).slice(2, 8)}`;
  const rpsBox = document.createElement('div');
  rpsBox.className = 'sdq-sim-controls__rpsbox';
  const rpsInput = document.createElement('input');
  rpsInput.type = 'text';
  rpsInput.inputMode = 'numeric';
  rpsInput.autocomplete = 'off';
  rpsInput.enterKeyHint = 'done';
  rpsInput.id = rpsLabel.htmlFor;
  rpsInput.setAttribute('data-testid', 'sim-rps');
  const rpsUnit = document.createElement('span');
  rpsUnit.textContent = 'RPS';
  rpsBox.append(rpsInput, rpsUnit);
  const stepButton = (direction: 1 | -1): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sdq-sim-controls__step';
    b.dataset.step = direction > 0 ? 'up' : 'down';
    b.setAttribute('data-testid', direction > 0 ? 'sim-rps-up' : 'sim-rps-down');
    b.textContent = direction > 0 ? '+' : '−';
    b.addEventListener('click', () => {
      const current = resolveIngressRps({ ...DEFAULT_SIMULATION, ...options.getSettings() });
      options.onChange({ rps: stepRpsTier(current, direction) });
      sync(options.getSettings());
    });
    return b;
  };
  const rpsUp = stepButton(1);
  const rpsDown = stepButton(-1);
  rpsWrap.append(rpsUp, rpsLabel, rpsBox, rpsDown);
  const commitRps = (): void => {
    const value = parseRpsInput(rpsInput.value);
    if (value != null) options.onChange({ rps: value });
    sync(options.getSettings());
  };
  rpsInput.addEventListener('change', commitRps);
  rpsInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      commitRps();
      return;
    }
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      const current = parseRpsInput(rpsInput.value) ?? resolveIngressRps({ ...DEFAULT_SIMULATION, ...options.getSettings() });
      options.onChange({ rps: stepRpsTier(current, ev.key === 'ArrowUp' ? 1 : -1) });
      sync(options.getSettings());
    }
  });

  const clock = document.createElement('div');
  clock.className = 'sdq-sim-controls__clock';
  clock.setAttribute('data-testid', 'sim-clock');
  const clockLabel = document.createElement('span');
  const clockValue = document.createElement('b');
  clock.append(clockLabel, clockValue);

  const speedGroup = document.createElement('div');
  speedGroup.className = 'sdq-sim-controls__speed';
  speedGroup.setAttribute('role', 'group');
  speedGroup.setAttribute('data-testid', 'sim-speed');
  const speedButtons = SPEED_STEPS.map((step) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = `${step}×`;
    b.dataset.speed = String(step);
    b.setAttribute('data-testid', `sim-speed-${step}`);
    b.addEventListener('click', () => {
      options.onChange({ speed: step });
      sync(options.getSettings());
    });
    return b;
  });
  speedGroup.append(...speedButtons);

  const traffic = makeSlider('traffic', 'sim.traffic', 0, TRAFFIC_SLIDER_STEPS, 'sim-traffic');
  const marks = document.createElement('datalist');
  marks.id = `sdq-sim-traffic-marks-${Math.random().toString(36).slice(2, 8)}`;
  for (const mark of TRAFFIC_MARKS_RPS) {
    const option = document.createElement('option');
    option.value = String(rpsToTrafficPosition(mark));
    option.dataset.rps = String(mark);
    marks.append(option);
  }
  traffic.input.setAttribute('list', marks.id);
  traffic.field.append(marks);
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
  meters.append(rpsWrap, traffic.field, rw.field, clock, speedGroup);
  root.append(top, meters);
  container.append(root);

  const ticker = options.ticker ?? defaultTicker;
  let simSeconds = 0;
  let wasRunning = false;
  let stopTicker: (() => void) | null = null;
  const renderClock = (running: boolean): void => {
    clock.dataset.running = String(running);
    clockLabel.textContent = t('sim.clock');
    clockValue.textContent = running ? formatSimClock(simSeconds) : t('sim.clockStopped');
    clock.title = t('sim.clock');
  };
  const setRunning = (running: boolean): void => {
    if (running === wasRunning) return;
    wasRunning = running;
    stopTicker?.();
    stopTicker = null;
    simSeconds = 0;
    if (running) {
      stopTicker = ticker(() => {
        simSeconds += { ...DEFAULT_SIMULATION, ...options.getSettings() }.speed;
        renderClock(true);
      });
    }
  };

  const sync = (settings: SimulationSettings): void => {
    const s = { ...DEFAULT_SIMULATION, ...settings };
    const locked = options.isLoadLocked?.() ?? false;
    root.dataset.loadLocked = String(locked);
    for (const el of [rpsWrap, traffic.field, rw.field, hint]) el.hidden = locked;
    setRunning(s.running);
    renderClock(s.running);
    start.dataset.running = String(s.running);
    start.replaceChildren(uiIcon(s.running ? 'stop' : 'play'), document.createTextNode(t(s.running ? 'sim.stop' : 'sim.start')));
    start.setAttribute('aria-keyshortcuts', 'Shift+Enter');
    start.title = `${t(s.running ? 'sim.stop' : 'sim.start')} (Shift+Enter)`;
    rpsLabel.textContent = t('sim.ingress');
    rpsUp.setAttribute('aria-label', t('sim.rpsUp'));
    rpsDown.setAttribute('aria-label', t('sim.rpsDown'));
    for (const b of speedButtons) {
      b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === s.speed));
      b.setAttribute('aria-label', tReplace('sim.speedStep', { n: b.dataset.speed ?? '' }));
    }
    speedGroup.setAttribute('aria-label', t('sim.speed'));
    for (const slider of [traffic, rw]) {
      const name = slider.field.querySelector<HTMLElement>('[data-label-key]');
      if (name?.dataset.labelKey) {
        name.textContent = t(name.dataset.labelKey);
        slider.input.setAttribute('aria-label', name.textContent);
      }
    }
    const ingress = resolveIngressRps(s);
    if (document.activeElement !== rpsInput) {
      rpsInput.value = new Intl.NumberFormat(getLocale() === 'en' ? 'en-US' : 'pt-BR').format(Math.round(ingress));
    }
    traffic.input.value = String(rpsToTrafficPosition(ingress));
    traffic.valueEl.textContent = formatRps(ingress);
    traffic.input.setAttribute('aria-valuetext', traffic.valueEl.textContent);
    for (const option of marks.options) option.label = formatRps(Number(option.dataset.rps)).replace(' RPS', '');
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
    getSimSeconds: () => simSeconds,
    destroy: () => {
      window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
      stopTicker?.();
      root.remove();
    },
  };
}
