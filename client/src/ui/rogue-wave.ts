import type { RoundRecord, RunState, WaveSegment } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { motionChoice } from '../vfx/motion';
import { uiIcon } from '../theme/runes';
import { MQ } from './breakpoints';
import { strikeIcon } from './rogue-glyphs';
import { curseLabel, fmtDec, fmtInt } from './rogue-format';

export type WaveSegmentState = 'ok' | 'warn' | 'hot';

/** Segment colour of the wave strip, with the word next to it (never colour alone). */
export function segmentState(seg: WaveSegment, slo: { availability: number; p99Ms: number }): WaveSegmentState {
  if (seg.availability < slo.availability || seg.p99 > slo.p99Ms) return 'hot';
  if (seg.hottestPct >= 85) return 'warn';
  return 'ok';
}

export interface RogueWaveTimer {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface RogueWaveOptions {
  /** Real time the 60 simulated seconds take (VFX.md: 6 s). */
  durationMs?: number;
  /** Movimento reduzido: the strip shows the result at once. */
  reducedMotion?: () => boolean;
  timer?: RogueWaveTimer;
  /** How long the finished strip stays before it folds away (ms); 0 keeps it. */
  lingerMs?: number;
}

export interface RogueWave {
  root: HTMLElement;
  /** Plays the wave that just ended; `done` runs when the result is on screen (at once with reduced motion). */
  play(record: RoundRecord, state: RunState, done: () => void): void;
  /** Jumps to the result ("Ver resultado"). */
  skip(): void;
  playing(): boolean;
  hide(): void;
  destroy(): void;
}

function defaultReduced(): boolean {
  const choice = motionChoice();
  if (choice !== null) return choice;
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function injectStyles(): void {
  if (document.getElementById('sdq-rogue-wave-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-rogue-wave-styles';
  style.textContent = `
    .sdq-rwave {
      position: fixed; top: calc(var(--cv-top) + var(--cv-hud, 0px)); left: var(--cv-left); right: var(--cv-right);
      min-height: var(--cv-incident, 44px); z-index: 14; display: flex; align-items: center; gap: 12px; padding: 4px 8px 4px 12px;
      background: var(--g-crypt); border-bottom: 1px solid var(--g-line-rune); color: var(--g-bone); font: 500 14px var(--g-font-body); box-sizing: border-box;
    }
    .sdq-rwave[hidden] { display: none; }
    .sdq-rwave__label { flex: none; font-weight: 700; white-space: nowrap; }
    .sdq-rwave__track { position: relative; flex: 1 1 auto; min-width: 120px; height: 22px; border-radius: 3px; background: var(--g-stone-hi); overflow: hidden; }
    .sdq-rwave__seg { position: absolute; top: 0; bottom: 0; display: grid; place-items: center; border-right: 1px solid var(--g-crypt); background: color-mix(in srgb, var(--g-ok) 45%, var(--g-stone)); color: var(--g-ink); }
    .sdq-rwave__seg[data-state="warn"] { background: color-mix(in srgb, var(--g-warn) 70%, var(--g-stone)); }
    .sdq-rwave__seg[data-state="hot"] { background: var(--g-hot); box-shadow: inset 0 -4px 0 var(--g-hot-night); }
    .sdq-rwave__seg svg { width: 14px; height: 14px; }
    .sdq-rwave__veil { position: absolute; top: 0; bottom: 0; right: 0; left: 0; background: var(--g-stone-hi); transform-origin: right center; }
    .sdq-rwave__head { position: absolute; top: -2px; bottom: -2px; left: 0; width: 2px; background: var(--g-parchment); }
    .sdq-rwave[data-phase="play"] .sdq-rwave__veil { animation: sdq-rwave-veil var(--rw-ms, 6000ms) linear forwards; }
    .sdq-rwave[data-phase="play"] .sdq-rwave__head { animation: sdq-rwave-head var(--rw-ms, 6000ms) linear forwards; }
    .sdq-rwave[data-phase="done"] .sdq-rwave__veil, .sdq-rwave[data-phase="done"] .sdq-rwave__head { display: none; }
    @keyframes sdq-rwave-veil { from { transform: scaleX(1); } to { transform: scaleX(0); } }
    @keyframes sdq-rwave-head { from { left: 0; } to { left: calc(100% - 2px); } }
    .sdq-rwave__result { flex: none; display: inline-flex; align-items: center; gap: 6px; font-weight: 700; white-space: nowrap; }
    .sdq-rwave__result svg { width: 18px; height: 18px; }
    .sdq-rwave__result[data-outcome="clean"] { color: var(--g-ok); }
    .sdq-rwave__result[data-outcome="wounded"] { color: var(--g-hot); }
    .sdq-rwave__btn { flex: none; min-height: 36px; min-width: 36px; display: inline-grid; place-items: center; padding: 0 10px; border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); background: none; color: var(--g-bone); font: 700 14px var(--g-font-body); cursor: pointer; }
    .sdq-rwave__btn:hover { background: var(--g-stone); }
    .sdq-rwave__btn:focus-visible { outline: 2px solid transparent; box-shadow: var(--g-focus); }
    .sdq-rwave__btn svg { width: 18px; height: 18px; }
    .sdq-rwave__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    @media ${MQ.touch} {
      .sdq-rwave { gap: 8px; padding: 4px 6px 4px 10px; flex-wrap: wrap; row-gap: 2px; }
      .sdq-rwave__label { font-size: 13px; }
      .sdq-rwave__track { order: 5; flex-basis: 100%; height: 14px; }
      .sdq-rwave__result { margin-left: auto; font-size: 13px; }
      .sdq-rwave__btn { min-height: 44px; min-width: 44px; }
    }
  `;
  document.head.append(style);
}

/** Wave strip (T19, design §11.1 item 3, VFX.md `rogue.wave.*`): 60 s timeline in 6 real seconds, segments and verdict. */
export function mountRogueWave(host: HTMLElement, options: RogueWaveOptions = {}): RogueWave {
  injectStyles();
  const timer: RogueWaveTimer = options.timer ?? { setTimeout: (fn, ms) => window.setTimeout(fn, ms), clearTimeout: (h) => window.clearTimeout(h as number) };
  const reduced = options.reducedMotion ?? defaultReduced;
  const durationMs = options.durationMs ?? 6000;
  const lingerMs = options.lingerMs ?? 6000;

  const root = document.createElement('div');
  root.className = 'sdq-rwave';
  root.setAttribute('role', 'region');
  root.setAttribute('data-testid', 'rogue-wave');
  root.hidden = true;
  const label = document.createElement('span');
  label.className = 'sdq-rwave__label';
  const track = document.createElement('div');
  track.className = 'sdq-rwave__track';
  track.setAttribute('role', 'img');
  track.setAttribute('data-testid', 'rogue-wave-track');
  const list = document.createElement('ul');
  list.className = 'sdq-rwave__sr';
  list.setAttribute('data-testid', 'rogue-wave-segments');
  const result = document.createElement('span');
  result.className = 'sdq-rwave__result';
  result.setAttribute('role', 'status');
  result.setAttribute('aria-live', 'polite');
  result.setAttribute('data-testid', 'rogue-wave-outcome');
  const action = document.createElement('button');
  action.type = 'button';
  action.className = 'sdq-rwave__btn';
  action.setAttribute('data-testid', 'rogue-wave-skip');
  root.append(label, track, list, result, action);
  host.append(root);
  /* notices over the canvas sit below the strip, which grows past the curse strip on touch */
  const html = document.documentElement;
  const heightWatch = typeof ResizeObserver === 'function' ? new ResizeObserver(() => html.style.setProperty('--rogue-wave-h', `${root.offsetHeight}px`)) : null;
  heightWatch?.observe(root);

  let handle: unknown = null;
  let lingerHandle: unknown = null;
  let pendingDone: (() => void) | null = null;
  let current: RoundRecord | null = null;

  const showResult = (): void => {
    if (!current) return;
    root.dataset.phase = 'done';
    const w = current.wave;
    result.dataset.outcome = w.outcome;
    result.replaceChildren(
      uiIcon(w.outcome === 'clean' ? 'check' : 'flame'),
      document.createTextNode(w.outcome === 'clean' ? tReplace('rogueWave.clean', { points: fmtInt(current.points) }) : tReplace('rogueWave.wounded', { damage: current.damage, points: fmtInt(current.points) })),
    );
    action.replaceChildren(uiIcon('close'));
    action.setAttribute('aria-label', t('rogueWave.close'));
    action.title = t('rogueWave.close');
    action.setAttribute('data-testid', 'rogue-wave-close');
  };

  const finish = (): void => {
    if (handle !== null) timer.clearTimeout(handle);
    handle = null;
    showResult();
    const done = pendingDone;
    pendingDone = null;
    done?.();
    if (lingerMs > 0) {
      if (lingerHandle !== null) timer.clearTimeout(lingerHandle);
      lingerHandle = timer.setTimeout(() => {
        lingerHandle = null;
        if (!root.contains(document.activeElement)) root.hidden = true;
      }, lingerMs);
    }
  };

  action.addEventListener('click', () => {
    if (root.dataset.phase === 'play') finish();
    else api.hide();
  });

  const api: RogueWave = {
    root,
    play(record, state, done) {
      if (handle !== null) timer.clearTimeout(handle);
      if (lingerHandle !== null) timer.clearTimeout(lingerHandle);
      lingerHandle = null;
      pendingDone?.();
      current = record;
      pendingDone = done;
      const w = record.wave;
      const names = new Map((state.lastGraph?.nodes ?? []).map((n) => [n.id, n.label]));
      root.hidden = false;
      root.setAttribute('aria-label', tReplace('rogueWave.region', { n: record.round }));
      label.textContent = tReplace('rogueWave.label', { n: record.round, rps: fmtInt(w.rps) });
      track.setAttribute('aria-label', tReplace('rogueWave.timeline', { n: record.round }));
      const total = Math.max(1, w.segments[w.segments.length - 1]?.t1 ?? 60);
      const segs: HTMLElement[] = [];
      const items: HTMLElement[] = [];
      for (const seg of w.segments) {
        const st = segmentState(seg, w.slo);
        const el = document.createElement('span');
        el.className = 'sdq-rwave__seg';
        el.dataset.state = st;
        el.style.left = `${(seg.t0 / total) * 100}%`;
        el.style.width = `${((seg.t1 - seg.t0) / total) * 100}%`;
        if (seg.active.length > 0) el.append(strikeIcon());
        else if (st === 'hot') el.append(uiIcon('flame'));
        const what = seg.active.length > 0 ? seg.active.map((id) => curseLabel(id)).join(', ') : t('rogueWave.base');
        const text = `${tReplace('rogueWave.segment', { t0: fmtInt(seg.t0), t1: fmtInt(seg.t1), what, avail: fmtDec(seg.availability, 2), p99: fmtInt(seg.p99) })} · ${t(`rogueWave.state.${st}`)}${seg.hottestId && names.get(seg.hottestId) ? ` · ${names.get(seg.hottestId)} ${fmtInt(seg.hottestPct)}%` : ''}`;
        el.title = text;
        segs.push(el);
        const li = document.createElement('li');
        li.textContent = text;
        items.push(li);
      }
      const veil = document.createElement('span');
      veil.className = 'sdq-rwave__veil';
      const head = document.createElement('span');
      head.className = 'sdq-rwave__head';
      track.replaceChildren(...segs, veil, head);
      list.replaceChildren(...items);
      if (reduced()) {
        finish();
        return;
      }
      root.dataset.phase = 'play';
      root.style.setProperty('--rw-ms', `${durationMs}ms`);
      result.removeAttribute('data-outcome');
      result.textContent = t('rogueWave.running');
      action.textContent = t('rogueWave.skip');
      action.removeAttribute('aria-label');
      action.title = '';
      action.setAttribute('data-testid', 'rogue-wave-skip');
      handle = timer.setTimeout(finish, durationMs);
    },
    skip() {
      if (root.dataset.phase === 'play') finish();
    },
    playing: () => root.dataset.phase === 'play' && !root.hidden,
    hide() {
      if (root.dataset.phase === 'play') finish();
      root.hidden = true;
    },
    destroy() {
      if (handle !== null) timer.clearTimeout(handle);
      if (lingerHandle !== null) timer.clearTimeout(lingerHandle);
      heightWatch?.disconnect();
      html.style.removeProperty('--rogue-wave-h');
      root.remove();
    },
  };
  return api;
}
