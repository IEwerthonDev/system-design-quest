import { CATEGORY_RARITY, getComponentMeta } from '@sdq/shared';
import { createSvgEdgeLayer, prefersReducedMotion, type EdgeEndpoints } from '../blueprint/svg-edges';
import { getLocale, LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { t } from '../i18n/t';
import { runeIcon } from '../theme/runes';
import {
  evaluateStage,
  rpsToSlider,
  sliderToRps,
  STAGE_EDGES,
  STAGE_MIN_RPS,
  STAGE_NODES,
  type StageState,
} from './stage-graph';

export interface LandingStage {
  root: HTMLElement;
  setRps(rps: number): void;
  getState(): StageState;
  destroy(): void;
}

type Box = { x: number; y: number; w: number; h: number };

const WIDE: { size: { w: number; h: number }; boxes: Record<string, Box> } = {
  size: { w: 780, h: 400 },
  boxes: {
    web: { x: 8, y: 170, w: 150, h: 60 },
    lb: { x: 196, y: 170, w: 170, h: 60 },
    app: { x: 404, y: 170, w: 170, h: 60 },
    redis: { x: 610, y: 30, w: 160, h: 60 },
    db: { x: 610, y: 170, w: 160, h: 60 },
    mq: { x: 610, y: 310, w: 160, h: 60 },
  },
};

const TALL: typeof WIDE = {
  size: { w: 360, h: 470 },
  boxes: {
    web: { x: 95, y: 0, w: 170, h: 60 },
    lb: { x: 95, y: 110, w: 170, h: 60 },
    app: { x: 95, y: 220, w: 170, h: 60 },
    redis: { x: 0, y: 380, w: 114, h: 76 },
    db: { x: 123, y: 380, w: 114, h: 76 },
    mq: { x: 246, y: 380, w: 114, h: 76 },
  },
};

function injectStyles(): void {
  if (document.getElementById('sdq-stage-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-stage-styles';
  style.textContent = `
    .sdq-stage { display: grid; }
    .sdq-stage__cap { display: flex; align-items: baseline; gap: 10px; padding: 12px 16px; border-bottom: 1px solid var(--g-line-iron); font-size: 15px; }
    .sdq-stage__cap b { color: var(--g-bone); }
    .sdq-stage__cap span { color: var(--g-dust); }
    .sdq-stage__live { margin-left: auto; font: 600 13px var(--g-font-mono); color: var(--g-ok); }
    .sdq-stage__view {
      position: relative; overflow: hidden; padding: 16px;
      background-color: var(--g-abyss);
      background-image: linear-gradient(var(--sdq-canvas-grid) 1px, transparent 1px), linear-gradient(90deg, var(--sdq-canvas-grid) 1px, transparent 1px);
      background-size: 32px 32px;
    }
    .sdq-stage__world { position: relative; transform-origin: 0 0; }
    .sdq-stage__world svg { overflow: visible; }
    .sdq-stage-node {
      --rc: var(--g-normal);
      position: absolute; display: grid; grid-template-columns: 30px 1fr; gap: 2px 8px; align-items: center;
      padding: 6px 8px; background: var(--g-crypt); border-radius: var(--g-r-panel);
      border: 1px solid color-mix(in srgb, var(--rc) 50%, var(--g-line-iron)); z-index: 2;
    }
    .sdq-stage-node[data-rarity="magic"] { --rc: var(--g-magic); }
    .sdq-stage-node[data-rarity="rare"] { --rc: var(--g-rare); }
    .sdq-stage-node[data-rarity="unique"] { --rc: var(--g-unique); }
    .sdq-stage-node[data-state="warn"] { border-color: var(--g-warn); }
    .sdq-stage-node[data-state="hot"] { border-color: var(--g-hot); box-shadow: 0 0 0 1px var(--g-hot); }
    .sdq-stage-node__socket { grid-row: span 2; width: 30px; height: 30px; display: grid; place-items: center; border-radius: 50%; background: var(--g-abyss); color: var(--rc); border: 1px solid color-mix(in srgb, var(--rc) 50%, transparent); }
    .sdq-stage-node__socket svg { width: 20px; height: 20px; }
    .sdq-stage-node__name { font: 700 13px/1.1 var(--g-font-body); color: var(--rc); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sdq-stage-node__vigor { display: flex; align-items: center; gap: 6px; font: 500 11px var(--g-font-mono); color: var(--g-ash); white-space: nowrap; }
    .sdq-stage-node__bar { flex: 1; min-width: 20px; height: 4px; background: var(--g-stone-hi); border-radius: 1px; overflow: hidden; }
    .sdq-stage-node__bar > span { display: block; height: 100%; background: var(--g-ok); }
    .sdq-stage-node[data-state="warn"] .sdq-stage-node__bar > span { background: var(--g-warn); }
    .sdq-stage-node[data-state="hot"] .sdq-stage-node__bar > span { background: var(--g-hot); }
    .sdq-stage-node__flag {
      position: absolute; top: -12px; right: 6px; padding: 1px 6px; border: 1px solid var(--g-hot);
      background: var(--g-hot-night); color: var(--g-hot); font: 700 12px/1.3 var(--g-font-body); border-radius: var(--g-r-ctl);
    }
    .sdq-stage-node__flag[hidden] { display: none; }
    .sdq-stage__panel { margin: 0 16px 16px; padding: 14px 16px; border: 1px solid var(--g-line-rune); border-radius: var(--g-r-panel); background: var(--g-crypt); display: grid; gap: 8px; }
    .sdq-stage__row { display: grid; grid-template-columns: auto 1fr auto; gap: 14px; align-items: center; }
    .sdq-stage__row label { font: 700 15px var(--g-font-body); }
    .sdq-stage__row input { width: 100%; min-height: var(--g-touch); margin: 0; accent-color: var(--g-arcane); }
    .sdq-stage__rps { font: 600 17px var(--g-font-mono); min-width: 7ch; text-align: right; }
    .sdq-stage__readout { margin: 0; font-size: 15px; color: var(--g-ash); }
    .sdq-stage__readout b { color: var(--g-hot); }
    .sdq-stage__readout[data-ok="true"] b { color: var(--g-ok); }
  `;
  document.head.append(style);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/**
 * Live stage of the landing: the tutorial graph, read-only, driven by the real engine
 * (evaluateSimulation) every time the traffic slider moves.
 */
export function mountLandingStage(host: HTMLElement, options: { storage?: Storage } = {}): LandingStage {
  injectStyles();
  const tt = (key: string): string => t(key, getLocale(options.storage), options.storage);
  const root = el('div', 'sdq-stage');
  const cap = el('figcaption', 'sdq-stage__cap');
  const capTitle = el('b');
  const capSub = el('span');
  const live = el('span', 'sdq-stage__live');
  cap.append(capTitle, capSub, live);
  const view = el('div', 'sdq-stage__view');
  const world = el('div', 'sdq-stage__world');
  view.append(world);
  const panel = el('div', 'sdq-stage__panel');
  const row = el('div', 'sdq-stage__row');
  const label = el('label');
  label.htmlFor = 'sdq-stage-traffic';
  const slider = el('input');
  slider.type = 'range';
  slider.id = 'sdq-stage-traffic';
  slider.min = '0';
  slider.max = '1000';
  slider.step = '1';
  slider.value = String(rpsToSlider(STAGE_MIN_RPS));
  slider.setAttribute('data-testid', 'landing-traffic');
  const rpsOut = el('output', 'sdq-stage__rps');
  rpsOut.htmlFor.add(slider.id);
  row.append(label, slider, rpsOut);
  const readout = el('p', 'sdq-stage__readout');
  readout.setAttribute('aria-live', 'polite');
  readout.setAttribute('data-testid', 'landing-readout');
  panel.append(row, readout);
  root.append(cap, view, panel);
  host.replaceChildren(root);
  host.setAttribute('aria-labelledby', 'sdq-stage-caption');
  capTitle.id = 'sdq-stage-caption';

  const edgeLayer = createSvgEdgeLayer(world);
  const cards = new Map<string, { root: HTMLElement; bar: HTMLElement; vigor: HTMLElement; flag: HTMLElement; cat: string }>();
  for (const n of STAGE_NODES) {
    const meta = getComponentMeta(n.type);
    const card = el('div', 'sdq-stage-node');
    card.dataset.rarity = CATEGORY_RARITY[meta.category];
    card.setAttribute('data-testid', `landing-node-${n.id}`);
    const socket = el('div', 'sdq-stage-node__socket');
    socket.append(runeIcon(n.type));
    const name = el('div', 'sdq-stage-node__name', n.id === 'app' ? `${n.label} ×3` : n.label);
    const vigor = el('div', 'sdq-stage-node__vigor');
    const bar = el('span', 'sdq-stage-node__bar');
    bar.append(el('span'));
    const vigorText = el('span');
    vigor.append(bar, vigorText);
    const flag = el('span', 'sdq-stage-node__flag');
    flag.hidden = true;
    card.append(socket, name, vigor, flag);
    world.append(card);
    cards.set(n.id, { root: card, bar, vigor: vigorText, flag, cat: meta.category });
  }

  let layout = WIDE;
  let state = evaluateStage(STAGE_MIN_RPS);

  const fmt = (): Intl.NumberFormat => new Intl.NumberFormat(getLocale(options.storage) === 'en' ? 'en-US' : 'pt-BR');

  const applyLayout = (): void => {
    const width = view.clientWidth - 32;
    layout = width > 0 && width < 600 ? TALL : WIDE;
    const scale = width > 0 ? Math.min(1.15, width / layout.size.w) : 1;
    world.style.width = `${layout.size.w}px`;
    world.style.height = `${layout.size.h}px`;
    world.style.transform = `scale(${scale})`;
    view.style.height = `${Math.round(layout.size.h * scale) + 32}px`;
    for (const n of STAGE_NODES) {
      const box = layout.boxes[n.id]!;
      const c = cards.get(n.id)!;
      Object.assign(c.root.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, minHeight: `${box.h}px` });
    }
    renderEdges();
  };

  const renderEdges = (): void => {
    const tall = layout === TALL;
    const endpoints: Record<string, EdgeEndpoints> = {};
    for (const e of STAGE_EDGES) {
      const a = layout.boxes[e.from]!;
      const b = layout.boxes[e.to]!;
      endpoints[e.id] = tall
        ? { from: { x: a.x + a.w / 2, y: a.y + a.h }, to: { x: b.x + b.w / 2, y: b.y } }
        : { from: { x: a.x + a.w, y: a.y + a.h / 2 }, to: { x: b.x, y: b.y + b.h / 2 } };
    }
    const status: Record<string, 'ok' | 'warn' | 'invalid'> = {};
    for (const e of STAGE_EDGES) {
      if (state.nodes[e.to]?.level === 'hot') status[e.id] = 'invalid';
    }
    const boxes = Object.values(layout.boxes);
    edgeLayer.sync(
      STAGE_EDGES.map((e) => ({ id: e.id, from: e.from, to: e.to, direction: 'forward' as const })),
      endpoints,
      true,
      1,
      status,
      state.edgeRps,
      boxes,
    );
  };

  const render = (): void => {
    const f = fmt();
    capTitle.textContent = tt('landing.stage.caption');
    capSub.textContent = tt('landing.stage.sub');
    live.textContent = prefersReducedMotion() ? tt('landing.stage.liveStill') : tt('landing.stage.live');
    label.textContent = tt('landing.stage.traffic');
    rpsOut.textContent = `${f.format(state.rps)} RPS`;
    slider.setAttribute('aria-valuetext', `${f.format(state.rps)} RPS`);
    for (const n of STAGE_NODES) {
      const s = state.nodes[n.id]!;
      const c = cards.get(n.id)!;
      c.root.dataset.state = s.level;
      (c.bar.firstElementChild as HTMLElement).style.width = `${Math.min(100, s.utilPct)}%`;
      c.vigor.textContent = `${s.utilPct}% · ${s.latencyMs < 10 ? s.latencyMs.toFixed(1) : Math.round(s.latencyMs)}ms`;
      c.flag.hidden = s.level !== 'hot';
      c.flag.textContent = tt('landing.stage.flag');
    }
    readout.replaceChildren();
    if (state.bottleneck) {
      readout.dataset.ok = 'false';
      const extra = state.hot.length > 1 ? ` ${tt('landing.stage.more').replace('{n}', String(state.hot.length - 1))}` : ` ${tt('landing.stage.drag')}`;
      const reason =
        getLocale(options.storage) === 'pt-BR' && state.bottleneck.reason
          ? state.bottleneck.reason.charAt(0).toLowerCase() + state.bottleneck.reason.slice(1)
          : tt('landing.stage.reasonFallback');
      const node = state.bottleneck.id === 'mq' ? tt('landing.queue') : state.bottleneck.label;
      readout.append(
        Object.assign(el('b'), { textContent: tt('landing.stage.isBottleneck').replace('{node}', node) }),
        document.createTextNode(`: ${reason}.${extra}`),
      );
    } else {
      readout.dataset.ok = 'true';
      readout.append(Object.assign(el('b'), { textContent: tt('landing.stage.ok') }));
    }
    renderEdges();
  };

  let timer: ReturnType<typeof setTimeout> | null = null;
  slider.addEventListener('input', () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      state = evaluateStage(sliderToRps(Number(slider.value)));
      render();
    }, 50);
  });

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => applyLayout()) : null;
  ro?.observe(view);
  window.addEventListener(LOCALE_CHANGE_EVENT, render);
  applyLayout();
  render();

  return {
    root,
    setRps(rps) {
      slider.value = String(rpsToSlider(rps));
      state = evaluateStage(rps);
      render();
    },
    getState: () => state,
    destroy() {
      if (timer) clearTimeout(timer);
      ro?.disconnect();
      window.removeEventListener(LOCALE_CHANGE_EVENT, render);
      edgeLayer.destroy();
      root.remove();
    },
  };
}
