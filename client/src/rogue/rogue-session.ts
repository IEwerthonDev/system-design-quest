import type { ArchitectureGraph, CurseId, RunLog, RunState, WaveResult } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { mountRogueHud, type RogueHud } from '../ui/rogue-hud';
import { mountRoguePanel, lastWaveText, type RoguePanel } from '../ui/rogue-panel';
import { ROGUE_SCREENS, type RogueScreen, type RogueScreens } from '../ui/rogue-screens';
import { curseLabel } from '../ui/rogue-format';
import type { RogueController, RogueResult, RogueStart } from './rogue-controller';

export interface RogueTimer {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface RogueChromeOptions {
  controller: RogueController;
  /** Session bar status slot (HUD items). */
  statusSlot: HTMLElement;
  /** Where the strip and the between-waves screens go. */
  host: HTMLElement;
  getGraph(): ArchitectureGraph;
  /** Sets the canvas simulation to the wave's load (live metrics follow the round). */
  applyLoad(rps: number, readRatio: number): void;
  notify(message: string, testId: string): void;
  /** Opens the panel on the Ultimato tab. */
  openPanel(): void;
  restart(start: RogueStart): void;
  exit(): void;
  onEnded?(state: RunState, log: RunLog): void;
  screens?: Partial<RogueScreens>;
  timer?: RogueTimer;
  /** Forecast debounce after a drawing change (ms). */
  forecastDelayMs?: number;
}

export interface RogueChrome {
  hud: RogueHud;
  panel: RoguePanel;
  /** The drawing changed: the forecast is recomputed after the debounce. */
  graphChanged(): void;
  /** Recomputes the forecast now (tests, locale change). */
  flush(): void;
  startWave(): RogueResult | null;
  destroy(): void;
}

function rejectionText(code: string, detail: string | undefined): string {
  const named = detail && code === 'BOUND_ANCHOR_BROKEN' ? curseLabel(detail as CurseId) : (detail ?? code);
  const key = `rogue.reject.${code}`;
  const text = tReplace(key, { detail: named });
  return text === key ? tReplace('rogue.reject.generic', { detail: code }) : text;
}

/** Ultimato chrome on the canvas: HUD, Ultimato tab, "Iniciar onda" and the screens between waves (T18). */
export function mountRogueChrome(options: RogueChromeOptions): RogueChrome {
  const c = options.controller;
  const timer: RogueTimer = options.timer ?? { setTimeout: (fn, ms) => window.setTimeout(fn, ms), clearTimeout: (h) => window.clearTimeout(h as number) };
  const delay = options.forecastDelayMs ?? 300;
  const screens: RogueScreens = { ...ROGUE_SCREENS, ...options.screens };

  let forecast: WaveResult | null = null;
  let pendingHandle: unknown = null;
  let screen: RogueScreen | null = null;
  let screenFor: string | null = null;

  const startWave = (): RogueResult | null => {
    if (c.status() !== 'building') return null;
    const g = options.getGraph();
    if (g.nodes.length === 0) {
      options.notify(t('rogue.reject.empty'), 'rogue-wave-rejected');
      return null;
    }
    const result = c.startWave(g);
    if (!result.ok) options.notify(rejectionText(result.code, result.detail), 'rogue-wave-rejected');
    return result;
  };

  const hud = mountRogueHud(options.statusSlot, options.host, {
    rounds: c.rules.rounds,
    onStartWave: () => void startWave(),
    onCurse: (id) => {
      options.openPanel();
      panel.focusCurse(id);
    },
  });
  const panel = mountRoguePanel(c.rules);

  const render = (): void => {
    const state = c.state();
    const next = c.nextWave();
    const shown = forecast ?? c.lastRound()?.wave ?? null;
    hud.render(state, { costUsd: shown?.costUsd ?? 0, capUsd: shown?.capUsd ?? next.capUsd, rps: shown?.rps ?? next.rps });
    panel.render(state, forecast);
  };

  const compute = (): void => {
    pendingHandle = null;
    forecast = c.status() === 'building' ? c.forecast(options.getGraph()) : null;
    panel.setPending(false);
    render();
  };

  const syncScreen = (): void => {
    const status = c.status();
    const want = status === 'crossroads' || status === 'blessing' || status === 'ended' ? `${status}:${c.state().round}:${c.log().commands.length}` : null;
    if (want === screenFor) return;
    screen?.destroy();
    screen = null;
    screenFor = want;
    if (!want) return;
    const ctx = { controller: c, restart: options.restart, exit: options.exit };
    screen = status === 'crossroads' ? screens.crossroads(options.host, ctx) : status === 'blessing' ? screens.blessing(options.host, ctx) : screens.end(options.host, ctx);
  };

  const unsubscribe = c.subscribe((change) => {
    if (change.cause === 'seal') {
      const text = lastWaveText(change.state);
      if (text && change.state.status === 'building') options.notify(text, 'rogue-wave-result');
    }
    if (change.state.status === 'building') {
      options.applyLoad(c.nextWave().rps, c.rules.load.readRatio);
    }
    compute();
    syncScreen();
  });
  const unsubscribeEnd = c.onEnded((state, log) => options.onEnded?.(state, log));

  compute();
  syncScreen();

  return {
    hud,
    panel,
    graphChanged() {
      if (pendingHandle !== null) timer.clearTimeout(pendingHandle);
      if (c.status() !== 'building') return;
      panel.setPending(true);
      pendingHandle = timer.setTimeout(compute, delay);
    },
    flush() {
      if (pendingHandle !== null) timer.clearTimeout(pendingHandle);
      compute();
    },
    startWave,
    destroy() {
      if (pendingHandle !== null) timer.clearTimeout(pendingHandle);
      unsubscribe();
      unsubscribeEnd();
      screen?.destroy();
      hud.destroy();
      panel.destroy();
    },
  };
}
