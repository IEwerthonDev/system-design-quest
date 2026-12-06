import { boonActsOn, type ArchitectureGraph, type CurseId, type RunLog, type RunState, type WaveResult } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { mountRogueHud, type RogueHud } from '../ui/rogue-hud';
import { mountRoguePanel, lastWaveText, type RoguePanel } from '../ui/rogue-panel';
import { ROGUE_SCREENS, type RogueScreen, type RogueScreens } from '../ui/rogue-screens';
import { curseLabel } from '../ui/rogue-format';
import { mountRogueCodex, type RogueCodex } from '../ui/rogue-codex';
import { mountRogueWave, type RogueWave, type RogueWaveOptions } from '../ui/rogue-wave';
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
  /** Wave strip timing (tests inject the timer and the reduced-motion switch). */
  wave?: RogueWaveOptions;
}

export interface RogueChrome {
  hud: RogueHud;
  panel: RoguePanel;
  codex: RogueCodex;
  wave: RogueWave;
  /** The drawing changed: the forecast is recomputed after the debounce. */
  graphChanged(): void;
  /** Recomputes the forecast now (tests, locale change). */
  flush(): void;
  startWave(): RogueResult | null;
  destroy(): void;
}

/** Pato de borracha (design §13.3): while it acts, the node that gives way first in the forecast, and when. */
export function rubberDuck(state: RunState, forecast: WaveResult | null, graph: ArchitectureGraph): { nodeId: string; label: string; second: number | null; pct: number } | null {
  if (!forecast?.peakNodeId) return null;
  if (!state.boons.some((b) => b.boonId === 'rubber_duck' && boonActsOn(b, state.round))) return null;
  const nodeId = forecast.peakNodeId;
  const label = graph.nodes.find((n) => n.id === nodeId)?.label ?? nodeId;
  const give = forecast.segments.find((s) => s.hottestId === nodeId && s.hottestPct >= 100);
  return { nodeId, label, second: give ? give.t0 : null, pct: Math.round(forecast.peakPct) };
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

  let waveBusy = false;
  /** The run as it was before the wave: the HUD keeps it until the strip shows the result. */
  let held: RunState | null = null;
  let seen: RunState = c.state();
  const startWave = (): RogueResult | null => {
    if (c.status() !== 'building' || waveBusy) return null;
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
    onBoon: () => options.openPanel(),
    onCurse: (id) => {
      options.openPanel();
      panel.focusCurse(id);
    },
  });
  const panel = mountRoguePanel(c.rules);
  const wave = mountRogueWave(options.host, options.wave);
  const codex = mountRogueCodex(c.rules);

  const render = (): void => {
    const state = held ?? c.state();
    const next = c.nextWave();
    const shown = forecast ?? c.lastRound()?.wave ?? null;
    hud.render(state, { costUsd: shown?.costUsd ?? 0, capUsd: shown?.capUsd ?? next.capUsd, rps: shown?.rps ?? next.rps });
    panel.render(state, held ? null : forecast);
    if (waveBusy) hud.actionButton.disabled = true;
  };

  const markDuck = (): void => {
    const state = c.state();
    const duck = c.status() === 'building' && !held ? rubberDuck(state, forecast, options.getGraph()) : null;
    for (const node of document.querySelectorAll<HTMLElement>('.sdq-node[data-duck]')) node.removeAttribute('data-duck');
    if (duck) [...document.querySelectorAll<HTMLElement>('.sdq-node[data-node-id]')].find((n) => n.dataset.nodeId === duck.nodeId)?.setAttribute('data-duck', 'true');
    panel.setDuck(duck ? (duck.second === 0 ? tReplace('rogueDuck.markStart', { label: duck.label }) : duck.second != null ? tReplace('rogueDuck.mark', { label: duck.label, s: duck.second }) : tReplace('rogueDuck.peak', { label: duck.label, pct: duck.pct })) : null);
    if (typeof window !== 'undefined' && window.__GAME_STATE__?.rogue) window.__GAME_STATE__.rogue.duck = duck ? duck.nodeId : null;
  };

  const compute = (): void => {
    pendingHandle = null;
    forecast = c.status() === 'building' ? c.forecast(options.getGraph()) : null;
    panel.setPending(false);
    render();
    markDuck();
    codex.update(c.state(), options.getGraph());
  };

  const syncScreen = (): void => {
    if (waveBusy) return;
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
      const record = change.state.rounds[change.state.rounds.length - 1];
      if (record) {
        waveBusy = true;
        held = seen;
        wave.play(record, change.state, () => {
          waveBusy = false;
          held = null;
          markDuck();
          const text = lastWaveText(c.state());
          if (text && c.status() === 'building') options.notify(text, 'rogue-wave-result');
          render();
          syncScreen();
        });
      }
    }
    if (change.state.status === 'building') {
      options.applyLoad(c.nextWave().rps, c.rules.load.readRatio);
    }
    seen = change.state;
    compute();
    syncScreen();
  });
  const unsubscribeEnd = c.onEnded((state, log) => options.onEnded?.(state, log));

  compute();
  syncScreen();

  return {
    hud,
    panel,
    codex,
    wave,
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
      for (const node of document.querySelectorAll<HTMLElement>('.sdq-node[data-duck]')) node.removeAttribute('data-duck');
      screen?.destroy();
      wave.destroy();
      codex.destroy();
      hud.destroy();
      panel.destroy();
    },
  };
}
