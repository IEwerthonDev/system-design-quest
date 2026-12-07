import { counterRunes } from '../runes/links';
import { readLinks } from '../runes/read-links';
import { roundPoints, type CurseId, type RunState, type Ruleset, type WaveResult } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { boonLabel, boonLeft, boonText, curseCounter, curseLabel, fmtDec, fmtInt, loc, outcomeWord, relicLabel, tierText, usd } from './rogue-format';

/** Ultimato tab (design §11.1): forecast of the next wave, last wave, active curses, relics and boons. */
export interface RoguePanel {
  root: HTMLElement;
  /** Forecast is being recomputed (the debounce is running). */
  setPending(pending: boolean): void;
  render(state: RunState, forecast: WaveResult | null): void;
  /** Scrolls to an active curse and focuses it (chip in the strip). */
  focusCurse(id: CurseId): void;
  /** Pato de borracha line under the forecast (null hides it). */
  setDuck(text: string | null): void;
  destroy(): void;
}

function injectStyles(): void {
  if (document.getElementById('sdq-rogue-panel-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-rogue-panel-styles';
  style.textContent = `
    .sdq-rogue-panel { display: grid; gap: 16px; align-content: start; color: var(--g-bone); font: 15px/1.45 var(--g-font-body); }
    .sdq-rogue-panel h2 { margin: 0; font: 700 16px/1.25 var(--g-font-body); }
    .sdq-rogue-panel p { margin: 0; }
    .sdq-rogue-panel__forecast { display: grid; gap: 6px; }
    .sdq-rogue-panel__verdict { font-weight: 700; }
    .sdq-rogue-panel__verdict[data-outcome="clean"] { color: var(--g-ok); }
    .sdq-rogue-panel__verdict[data-outcome="wounded"] { color: var(--g-hot); }
    .sdq-rogue-panel__verdict[data-pending="true"] { color: var(--g-ash); font-weight: 500; }
    .sdq-rogue-panel__note { font-size: 13px; color: var(--g-dust); }
    .sdq-rogue-panel__stats { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 0; }
    .sdq-rogue-panel__stat { display: grid; gap: 2px; padding: 8px 10px; background: var(--g-stone); border-radius: var(--g-r-panel); min-width: 0; }
    .sdq-rogue-panel__stat dt { font-size: 13px; color: var(--g-dust); }
    .sdq-rogue-panel__stat dd { margin: 0; font: 600 16px var(--g-font-mono); font-variant-numeric: tabular-nums; }
    .sdq-rogue-panel__stat small { font-size: 12px; color: var(--g-dust); }
    .sdq-rogue-panel__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    .sdq-rogue-panel__list li { display: grid; gap: 2px; padding: 10px 12px; background: var(--g-stone); border-radius: var(--g-r-panel); }
    .sdq-rogue-panel__list li:focus-visible { outline: 2px solid transparent; box-shadow: var(--g-focus); }
    .sdq-rogue-panel__list b { font-size: 15px; }
    .sdq-rogue-panel__meta { font-size: 13px; color: var(--g-dust); }
    .sdq-rogue-panel__list p { font-size: 14px; color: var(--g-ash); }
    .sdq-rogue-panel__empty { font-size: 14px; color: var(--g-ash); }
    .sdq-rogue-panel__duck { padding: 10px 12px; border: 1px dashed var(--g-arcane-hi); border-radius: var(--g-r-panel); font-size: 14px; color: var(--g-bone); }
    .sdq-node[data-duck="true"] { outline: 2px dashed var(--g-arcane-hi); outline-offset: 4px; }
    .sdq-rogue-panel__last { padding: 10px 12px; background: var(--g-stone); border-radius: var(--g-r-panel); }
  `;
  document.head.append(style);
}

export function lastWaveText(state: RunState): string | null {
  const last = state.rounds[state.rounds.length - 1];
  if (!last) return null;
  const main =
    last.wave.outcome === 'clean'
      ? tReplace('rogue.wave.cleanFull', { n: last.round, points: fmtInt(last.points) })
      : tReplace('rogue.wave.wounded', { n: last.round, damage: last.damage, points: fmtInt(last.points) });
  const neck = bottleneckText(last.wave);
  return neck ? `${main} ${neck}` : main;
}

/** Peak utilization from which a curse is named as the one that moved the bottleneck (same bar as the wounded effect). */
const CURSED_PEAK_PCT = 85;

/** The clean-drawing bottleneck, or both it and the node the wave's curses pushed hardest when they differ. */
export function bottleneckText(wave: WaveResult): string | null {
  if (!wave.bottleneckLabel) return null;
  const curses = wave.peakCurses ?? [];
  const moved = wave.peakNodeId != null && wave.bottleneckId != null && wave.peakNodeId !== wave.bottleneckId;
  if (moved && curses.length > 0 && wave.peakLabel && wave.peakPct >= CURSED_PEAK_PCT) {
    const list = new Intl.ListFormat(loc() === 'en' ? 'en-US' : 'pt-BR', { type: 'conjunction' });
    return tReplace('rogue.wave.bottleneckCursed', {
      label: wave.bottleneckLabel,
      curses: list.format(curses.map(curseLabel)),
      peak: wave.peakLabel,
    });
  }
  return tReplace('rogue.wave.bottleneck', { label: wave.bottleneckLabel });
}

export function mountRoguePanel(rules: Ruleset): RoguePanel {
  injectStyles();
  const root = document.createElement('section');
  root.className = 'sdq-rogue-panel';
  root.setAttribute('data-testid', 'rogue-panel');

  const forecastBox = document.createElement('div');
  forecastBox.className = 'sdq-rogue-panel__forecast';
  const forecastTitle = document.createElement('h2');
  const verdict = document.createElement('p');
  verdict.className = 'sdq-rogue-panel__verdict';
  verdict.setAttribute('role', 'status');
  verdict.setAttribute('data-testid', 'rogue-forecast');
  const note = document.createElement('p');
  note.className = 'sdq-rogue-panel__note';
  const costRule = document.createElement('p');
  costRule.className = 'sdq-rogue-panel__note';
  costRule.setAttribute('data-testid', 'rogue-cost-rule');
  forecastBox.append(forecastTitle, verdict, note, costRule);

  const stats = document.createElement('dl');
  stats.className = 'sdq-rogue-panel__stats';
  stats.setAttribute('data-testid', 'rogue-forecast-stats');

  const lastBox = document.createElement('div');
  lastBox.className = 'sdq-rogue-panel__section';
  const lastTitle = document.createElement('h2');
  const last = document.createElement('p');
  last.className = 'sdq-rogue-panel__last';
  last.setAttribute('data-testid', 'rogue-last-wave');
  lastBox.append(lastTitle, last);

  const cursesTitle = document.createElement('h2');
  const curses = document.createElement('ul');
  curses.className = 'sdq-rogue-panel__list';
  curses.setAttribute('data-testid', 'rogue-curses-list');
  const boonsTitle = document.createElement('h2');
  const boons = document.createElement('ul');
  boons.className = 'sdq-rogue-panel__list';
  boons.setAttribute('data-testid', 'rogue-boons-list');
  const relicsTitle = document.createElement('h2');
  const relics = document.createElement('ul');
  relics.className = 'sdq-rogue-panel__list';
  relics.setAttribute('data-testid', 'rogue-relics-list');

  const duck = document.createElement('p');
  duck.className = 'sdq-rogue-panel__duck';
  duck.setAttribute('data-testid', 'rogue-duck');
  duck.hidden = true;

  root.append(forecastBox, stats, duck, lastBox, cursesTitle, curses, boonsTitle, boons, relicsTitle, relics);

  let pending = false;
  let lastState: RunState | null = null;
  let lastForecast: WaveResult | null = null;

  const stat = (label: string, value: string, sub: string): HTMLElement => {
    const box = document.createElement('div');
    box.className = 'sdq-rogue-panel__stat';
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.textContent = value;
    const small = document.createElement('small');
    small.textContent = sub;
    dd.append(document.createElement('br'), small);
    box.append(dt, dd);
    return box;
  };

  const renderForecast = (state: RunState, forecast: WaveResult | null): void => {
    forecastTitle.textContent = tReplace('rogue.forecast.title', { n: state.round });
    note.textContent = t('rogue.forecast.note');
    costRule.textContent = t('rogue.live.costRule');
    verdict.dataset.pending = String(pending);
    if (pending) {
      verdict.removeAttribute('data-outcome');
      verdict.textContent = t('rogue.forecast.pending');
    } else if (!forecast) {
      verdict.removeAttribute('data-outcome');
      verdict.textContent = t('rogue.forecast.empty');
    } else {
      verdict.dataset.outcome = forecast.outcome;
      verdict.textContent = forecast.outcome === 'clean' ? t('rogue.forecast.clean') : tReplace('rogue.forecast.wounded', { n: forecast.damage.total });
    }
    if (!forecast) {
      stats.replaceChildren();
      stats.hidden = true;
      return;
    }
    stats.hidden = false;
    const points = roundPoints(state.round, forecast.dangerSum, forecast.outcome, forecast.efficient, rules);
    const mult = 1 + (rules.score.dangerBonusPct / 100) * forecast.dangerSum;
    stats.replaceChildren(
      stat(t('rogue.stat.result'), outcomeWord(forecast.outcome), forecast.damage.total > 0 ? tReplace('rogue.stat.damage', { n: forecast.damage.total }) : t('rogue.stat.noDamage')),
      stat(t('rogue.stat.budget'), `${fmtDec(forecast.budgetUsedPct)}%`, tReplace('rogue.stat.slo', { v: `${fmtDec(forecast.slo.availability, 2)}%` })),
      stat(t('rogue.stat.p99'), `${fmtInt(forecast.p99Max)} ms`, tReplace('rogue.stat.slo', { v: `${fmtInt(forecast.slo.p99Ms)} ms` })),
      stat(t('rogue.stat.points'), `+${fmtInt(points)}`, forecast.dangerSum > 0 ? tReplace('rogue.stat.multiplier', { m: fmtDec(mult, 2) }) : ' '),
      stat(t('rogue.stat.cost'), usd(forecast.costUsd), tReplace('rogue.stat.cap', { v: usd(forecast.capUsd) })),
      ...(forecast.staleReadPct > 0
        ? [stat(t('rogue.stat.stale'), `${fmtDec(forecast.staleReadPct)}%`, tReplace('rogue.stat.staleSlo', { v: `${fmtDec(rules.consistency.staleReadSloPct)}%` }))]
        : []),
    );
  };

  const render: RoguePanel['render'] = (state, forecast) => {
    lastState = state;
    lastForecast = forecast;
    forecastBox.hidden = state.status !== 'building';
    renderForecast(state, state.status === 'building' ? forecast : null);

    const lastText = lastWaveText(state);
    lastBox.hidden = !lastText;
    lastTitle.textContent = t('rogue.panel.lastWave');
    last.textContent = lastText ?? '';
    const lastRound = state.rounds[state.rounds.length - 1];
    if (lastRound) last.dataset.outcome = lastRound.wave.outcome;

    cursesTitle.textContent = t('rogue.panel.curses');
    if (state.curses.length === 0) {
      const li = document.createElement('li');
      li.className = 'sdq-rogue-panel__empty';
      li.textContent = t('rogue.panel.cursesEmpty');
      curses.replaceChildren(li);
    } else {
      curses.replaceChildren(
        ...state.curses.map((c) => {
          const li = document.createElement('li');
          li.tabIndex = -1;
          li.dataset.curse = c.curseId;
          const b = document.createElement('b');
          b.textContent = `${curseLabel(c.curseId)} · ${tierText(c.tier)}`;
          const meta = document.createElement('span');
          meta.className = 'sdq-rogue-panel__meta';
          const target = c.targetNodeId ? state.lastGraph?.nodes.find((n) => n.id === c.targetNodeId)?.label : null;
          meta.textContent = [tReplace('rogue.panel.since', { n: c.since }), target ? tReplace('rogue.chip.target', { label: target }) : null].filter(Boolean).join(' · ');
          const p = document.createElement('p');
          p.textContent = tReplace('rogue.panel.counter', { text: curseCounter(c.curseId) });
          const read = readLinks(counterRunes(c.curseId), `curse-runes-${c.curseId}`);
          if (read) p.append(read);
          li.append(b, meta, p);
          return li;
        }),
      );
    }

    boonsTitle.textContent = t('rogue.panel.boons');
    boonsTitle.hidden = boons.hidden = state.boons.length === 0;
    boons.replaceChildren(
      ...state.boons.map((boon) => {
        const li = document.createElement('li');
        const b = document.createElement('b');
        b.textContent = boonLabel(boon.boonId);
        const meta = document.createElement('span');
        meta.className = 'sdq-rogue-panel__meta';
        meta.textContent = boonLeft(boon);
        const p = document.createElement('p');
        p.textContent = boonText(boon.boonId);
        li.append(b, meta, p);
        return li;
      }),
    );

    relicsTitle.textContent = t('rogue.panel.relics');
    relicsTitle.hidden = relics.hidden = state.relics.length === 0;
    relics.replaceChildren(
      ...state.relics.map((r) => {
        const li = document.createElement('li');
        const b = document.createElement('b');
        b.textContent = relicLabel(r.relicId);
        li.append(b);
        return li;
      }),
    );
  };

  return {
    root,
    setPending(next) {
      pending = next;
      if (lastState) renderForecast(lastState, lastState.status === 'building' ? lastForecast : null);
    },
    render,
    setDuck(text) {
      duck.hidden = text == null;
      duck.textContent = text ?? '';
    },
    focusCurse(id) {
      const li = curses.querySelector<HTMLElement>(`[data-curse="${id}"]`);
      li?.scrollIntoView?.({ block: 'nearest' });
      li?.focus();
    },
    destroy() {
      root.remove();
    },
  };
}
