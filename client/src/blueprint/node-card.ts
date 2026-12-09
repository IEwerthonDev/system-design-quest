import {
  defaultConfigForType,
  getComponentMeta,
  healthTone,
  nodeHealth,
  type ComponentNode,
  type ComponentType,
  type PressureLevel,
} from '@sdq/shared';
import { getLocale, LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { CATEGORY_RARITY } from '../theme/tokens';
import { runeIcon, uiIcon } from '../theme/runes';
import { cardTags, formatCount, nodeTypeLine } from './node-summary';
import { MQ } from '../ui/breakpoints';

export interface NodeCardCallbacks {
  onSelect(id: string): void;
  onReplicasChange(id: string, replicas: number): void;
  onDragStart(id: string, ev: PointerEvent): void;
  onOutHandleDown(id: string, ev: PointerEvent): void;
  onOpenDetails?(id: string): void;
}

export interface NodeChaosState {
  eventLabel: string;
  severity: 'down' | 'degraded';
  target: boolean;
}

/** What the simulation says about one node right now (CANVAS-V2 §1.2: Entrada, Saída, Sucesso, latência). */
export interface NodeLiveStats {
  inRps: number;
  outRps: number;
  /** 0..1 */
  success: number;
  utilization: number;
  /** Traffic origin (client): only Saída makes sense. */
  source: boolean;
  /** Share refused or failing, 0..1. */
  refused: number;
  failing: number;
}

export interface NodeCardHandle {
  root: HTMLElement;
  setSelected(selected: boolean): void;
  setPressure(
    level: PressureLevel | null,
    latencyMs?: number | null,
    reason?: string | null,
    stats?: NodeLiveStats | null,
  ): void;
  setChaos(state: NodeChaosState | null): void;
  sync(node: ComponentNode): void;
  destroy(): void;
}

function injectNodeCardStyles(): void {
  if (document.getElementById('sdq-node-card-styles')) {
    return;
  }
  const style = document.createElement('style');
  style.id = 'sdq-node-card-styles';
  style.textContent = `
    .sdq-node {
      --rc: var(--g-normal);
      position: absolute;
      width: 212px;
      padding: 12px;
      box-sizing: border-box;
      display: grid;
      gap: 10px;
      background: var(--g-crypt);
      border: 1px solid color-mix(in srgb, var(--rc) 50%, var(--g-line-iron));
      border-radius: var(--g-r-panel);
      color: var(--g-bone);
      font-family: var(--g-font-body);
      font-size: 15px;
      cursor: grab;
      user-select: none;
      -webkit-user-select: none;
      touch-action: none;
      z-index: 2;
    }
    .sdq-node[data-rarity="magic"] { --rc: var(--g-magic); }
    .sdq-node[data-rarity="rare"] { --rc: var(--g-rare); }
    .sdq-node[data-rarity="unique"] { --rc: var(--g-unique); }
    .sdq-node--selected { outline: 2px solid var(--g-arcane-hi); outline-offset: 3px; z-index: 4; }
    .sdq-node--pressure-warn { border-color: var(--g-warn); }
    .sdq-node--pressure-hot { border-color: var(--g-hot); box-shadow: 0 0 0 1px var(--g-hot); }
    .sdq-node--chaos { border-color: var(--g-hot); }
    .sdq-node--chaos::after {
      content: "";
      position: absolute;
      inset: -7px;
      border: 1px dashed var(--g-hot);
      border-radius: 6px;
      pointer-events: none;
    }
    .sdq-node--chaos[data-chaos="down"] { opacity: 0.78; }
    .sdq-node__flag {
      position: absolute;
      top: -14px;
      right: 10px;
      max-width: calc(100% - 20px);
      padding: 4px 7px;
      border: 1px solid currentColor;
      border-radius: var(--g-r-ctl);
      background: var(--g-crypt);
      font: 700 13px/1 var(--g-font-body);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .sdq-node__flag--hot { color: var(--g-hot); background: var(--g-hot-night); }
    .sdq-node__flag--warn { color: var(--g-warn); }
    .sdq-node__flag--chaos { left: 10px; right: auto; color: var(--g-hot); background: var(--g-hot-night); }
    .sdq-node:has(.sdq-node__flag--chaos:not([hidden])) .sdq-node__flag:not(.sdq-node__flag--chaos) { top: auto; bottom: -14px; }
    .sdq-node__head { display: grid; grid-template-columns: 40px minmax(0, 1fr); gap: 10px; align-items: center; }
    .sdq-node__socket {
      width: 40px; height: 40px; display: grid; place-items: center;
      border-radius: 50%; background: var(--g-abyss); color: var(--rc);
      border: 1px solid color-mix(in srgb, var(--rc) 55%, transparent);
    }
    .sdq-node__socket svg { width: 26px; height: 26px; }
    .sdq-node__text { min-width: 0; display: grid; gap: 2px; }
    .sdq-node__name { display: flex; align-items: baseline; gap: 6px; min-width: 0; }
    .sdq-node__label {
      min-width: 0; font: 700 18px/1.15 var(--g-font-body); color: var(--g-bone);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .sdq-node__reps {
      flex: none; font: 600 14px var(--g-font-mono); color: var(--g-ash);
      padding: 0 4px; border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl);
    }
    .sdq-node__type {
      font: 500 15px/1.2 var(--g-font-body); color: var(--rc);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .sdq-node__tags { display: flex; flex-wrap: wrap; gap: 4px 6px; }
    .sdq-node__tag {
      font: 500 14px/1.3 var(--g-font-mono); color: var(--g-ash);
      padding: 1px 6px; border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl);
      max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .sdq-node__metrics { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
    .sdq-node__metric { padding: 3px 7px; background: var(--g-stone); border-radius: 2px; display: grid; min-width: 0; }
    .sdq-node__metric span { font: 500 13px/1.2 var(--g-font-body); color: var(--g-dust); }
    .sdq-node__metric b {
      font: 600 16px/1.25 var(--g-font-mono); font-variant-numeric: tabular-nums;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .sdq-node__metric--wide { grid-column: 1 / -1; }
    .sdq-node__metric b[data-tone="hot"] { color: var(--g-hot); }
    .sdq-node__metric b[data-tone="warn"] { color: var(--g-warn); }
    .sdq-node__hp { position: relative; z-index: 4; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center; }
    .sdq-node__hp[hidden] { display: none; }
    .sdq-node__hp-bar {
      position: relative; height: 10px; overflow: hidden; border-radius: 2px;
      background: var(--g-abyss); border: 1px solid var(--g-line-iron);
    }
    .sdq-node__hp-bar i, .sdq-node__hp-bar s { position: absolute; inset: 0 auto 0 0; display: block; width: 100%; }
    .sdq-node__hp-bar s { background: var(--g-bone); opacity: 0.55; text-decoration: none; }
    .sdq-node__hp-bar i {
      background: var(--g-ok);
      background-image: repeating-linear-gradient(90deg, transparent 0 calc(10% - 1px), rgba(0, 0, 0, 0.35) calc(10% - 1px) 10%);
    }
    .sdq-node__hp[data-tone="warn"] .sdq-node__hp-bar i { background-color: var(--g-warn); }
    .sdq-node__hp[data-tone="hot"] .sdq-node__hp-bar i { background-color: var(--g-hot); }
    .sdq-node__hp[data-tone="hot"] .sdq-node__hp-bar { border-color: var(--g-hot); }
    .sdq-node__hp-num { min-width: 3ch; text-align: right; font: 700 14px/1 var(--g-font-mono); font-variant-numeric: tabular-nums; color: var(--g-ok); }
    .sdq-node__hp[data-tone="warn"] .sdq-node__hp-num { color: var(--g-warn); }
    .sdq-node__hp[data-tone="hot"] .sdq-node__hp-num { color: var(--g-hot); }
    html:not([data-reduce-motion]) .sdq-node__hp-bar i { transition: width 0.3s ease-out, background-color 0.3s; }
    html:not([data-reduce-motion]) .sdq-node__hp-bar s { transition: width 0.5s ease-in 0.45s; }
    @keyframes sdq-node-hp-hit { 0% { filter: brightness(2.2); } 100% { filter: none; } }
    html:not([data-reduce-motion]) .sdq-node__hp[data-hit] .sdq-node__hp-bar { animation: sdq-node-hp-hit 0.35s ease-out; }
    @media (prefers-reduced-motion: reduce) {
      .sdq-node__hp-bar i, .sdq-node__hp-bar s { transition: none !important; }
      .sdq-node__hp[data-hit] .sdq-node__hp-bar { animation: none !important; }
    }
    .sdq-blueprint--far .sdq-node__hp-bar { height: 22px; }
    .sdq-blueprint--far .sdq-node__hp-num { font-size: 26px; }
    .sdq-node__load { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center; }
    .sdq-node__ms-bar { height: 6px; border-radius: 1px; background: var(--g-stone); overflow: hidden; }
    .sdq-node__ms-bar i { display: block; height: 100%; width: 0; background: var(--g-ok); }
    .sdq-node__ms-bar--warn i { background: var(--g-warn); }
    .sdq-node__ms-bar--hot i { background: var(--g-hot); }
    .sdq-node__load-text { font: 600 14px var(--g-font-mono); color: var(--g-ash); white-space: nowrap; }
    .sdq-node__load-reason {
      margin: -4px 0 0; font: 500 13px/1.3 var(--g-font-body); color: var(--g-ash);
      display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
    }
    /* Tray under the selected card: it never changes the card's box, so edges and neighbours stay put. */
    .sdq-node__footer {
      display: none; align-items: center; justify-content: space-between; gap: 6px;
      position: absolute; left: -4px; right: -4px; top: calc(100% + 9px);
      padding: 6px 8px; background: var(--g-crypt);
      border: 1px solid var(--g-arcane-hi); border-radius: var(--g-r-panel); box-shadow: var(--g-float);
    }
    .sdq-node--selected .sdq-node__footer { display: flex; }
    .sdq-node__stepper { display: inline-flex; align-items: center; border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); }
    .sdq-node__stepper span { min-width: 40px; text-align: center; font: 600 14px var(--g-font-mono); }
    .sdq-node__rep-btn, .sdq-node__details, .sdq-node__tip {
      width: 34px; height: 34px; display: inline-grid; place-items: center; padding: 0;
      background: none; border: 0; border-radius: var(--g-r-ctl); color: var(--g-bone);
      font: 700 17px var(--g-font-body); cursor: pointer; touch-action: manipulation;
    }
    .sdq-node__rep-btn:hover, .sdq-node__details:hover, .sdq-node__tip:hover { background: var(--g-stone-hi); }
    .sdq-node__rep-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .sdq-node__details, .sdq-node__tip { border: 1px solid var(--g-line-iron); color: var(--g-ash); }
    .sdq-node__details svg { width: 18px; height: 18px; pointer-events: none; }
    .sdq-node__tip { font: 700 13px var(--g-font-mono); }
    .sdq-node__tip[hidden] { display: none; }
    .sdq-node__actions { display: inline-flex; gap: 6px; }
    .sdq-node__tip-bubble {
      position: absolute; left: 8px; right: 8px; bottom: calc(100% + 8px); z-index: 5;
      padding: 8px; border-radius: var(--g-r-panel); border: 1px solid var(--g-line-rune);
      background: var(--g-crypt); color: var(--g-bone); font-size: 13px; line-height: 1.35; box-shadow: var(--g-float);
    }
    .sdq-node__handle {
      position: absolute; width: 10px; height: 10px;
      background: var(--g-crypt); border: 1px solid var(--g-arcane); top: 50%;
      transform: translateY(-50%) rotate(45deg);
      z-index: 3;
      touch-action: none;
    }
    .sdq-node__handle--in { left: -6px; }
    .sdq-node__handle--out { right: -6px; }
    .sdq-node__handle::after { content: ""; position: absolute; inset: -10px; }
    /* Semantic zoom (B3b): below 60% the card keeps rune, name and load, in type big enough to read. */
    .sdq-blueprint--far .sdq-node__type,
    .sdq-blueprint--far .sdq-node__reps,
    .sdq-blueprint--far .sdq-node__tags,
    .sdq-blueprint--far .sdq-node__metrics,
    .sdq-blueprint--far .sdq-node__footer,
    .sdq-blueprint--far .sdq-node__tip-bubble,
    .sdq-blueprint--far .sdq-node__load-reason { display: none !important; }
    .sdq-blueprint--far .sdq-node { width: 188px; max-width: 188px; }
    .sdq-blueprint--far .sdq-node__label {
      font-size: 22px; line-height: 1.1; white-space: normal;
      display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
    }
    .sdq-blueprint--far .sdq-node__head { grid-template-columns: 44px minmax(0, 1fr); }
    .sdq-blueprint--far .sdq-node__socket { width: 44px; height: 44px; }
    .sdq-blueprint--far .sdq-node__socket svg { width: 30px; height: 30px; }
    .sdq-blueprint--far .sdq-node__ms-bar { height: 12px; }
    .sdq-blueprint--far .sdq-node__load-text { font-size: 20px; }
    .sdq-blueprint--far .sdq-node__flag { font-size: 18px; top: -20px; }
    .sdq-node[data-tray="above"] .sdq-node__footer { top: auto; bottom: calc(100% + 9px); }
    .sdq-node[data-tray="right"] .sdq-node__footer { top: 0; left: calc(100% + 9px); right: auto; width: max-content; }
    .sdq-node__line { display: none; margin: 0; font: 600 14px/1.2 var(--g-font-mono); color: var(--g-bone); font-variant-numeric: tabular-nums; white-space: nowrap; }
    .sdq-node__line > span { flex: none; }
    .sdq-node__lat[hidden] { display: none; }
    .sdq-node__line[data-tone="hot"] { color: var(--g-hot); }
    .sdq-node__line[data-tone="warn"] { color: var(--g-warn); }
    /* Portrait touch: the flow runs top to bottom, so the ports sit on top and bottom. */
    .sdq-blueprint--v .sdq-node .sdq-node__handle--in { left: 50%; right: auto; top: -14px; transform: translateX(-50%) rotate(45deg); }
    .sdq-blueprint--v .sdq-node .sdq-node__handle--out { left: 50%; right: auto; top: auto; bottom: -14px; transform: translateX(-50%) rotate(45deg); }
    .sdq-blueprint--v .sdq-node__flag:not(.sdq-node__flag--chaos) { left: calc(50% + 20px); right: auto; max-width: none; }
    /* Touch: compact card, one line of numbers while simulating (the four figures live in the sheet),
       no stepper on the card (it is in the sheet) and the bottleneck flag under the card, so it never
       fights the edge pill that comes in from above. */
    @media ${MQ.touch} {
      .sdq-node { width: 184px; padding: 8px; gap: 6px; }
      .sdq-node__head { grid-template-columns: 30px minmax(0, 1fr); gap: 6px; }
      .sdq-node__socket { width: 30px; height: 30px; }
      .sdq-node__socket svg { width: 20px; height: 20px; }
      .sdq-node__label { font-size: 15px; }
      .sdq-node__type { font-size: 13px; }
      .sdq-node__tag { font-size: 12px; }
      .sdq-node__tag:nth-child(n + 2) { display: none; }
      .sdq-node__footer, .sdq-node__load-reason, .sdq-node__metrics, .sdq-node__load-text { display: none !important; }
      .sdq-node__line:not([hidden]) { display: flex; flex-wrap: wrap; }
      .sdq-node__flag { top: auto; bottom: -14px; font-size: 12px; }
      .sdq-node__flag--chaos { top: -14px; bottom: auto; }
      .sdq-node:has(.sdq-node__flag--chaos:not([hidden])) .sdq-node__flag:not(.sdq-node__flag--chaos) { bottom: -14px; }
      .sdq-blueprint--far .sdq-node__flag { top: auto; bottom: -20px; }
      .sdq-blueprint--far .sdq-node__flag--chaos { top: -20px; bottom: auto; }
      .sdq-blueprint--far .sdq-node:has(.sdq-node__flag--chaos:not([hidden])) .sdq-node__flag:not(.sdq-node__flag--chaos) { bottom: -20px; }
      .sdq-node__handle::after { inset: -17px; }
      .sdq-blueprint--far .sdq-node { width: 184px; max-width: 184px; }
      .sdq-node__line { font-size: 13px; }
      .sdq-blueprint--far .sdq-node__line { font-size: 18px; }
      .sdq-blueprint--far .sdq-node__lat { flex-basis: 100%; }
      .sdq-blueprint--far .sdq-node__sep { display: none; }
      .sdq-node__hp-bar { height: 12px; }
      .sdq-node:has(.sdq-node__hp:not([hidden])) .sdq-node__load { display: none; }
    }
  `;
  document.head.append(style);
}

const pct = (v: number): string => `${Math.round(v * 100)}%`;

function successText(v: number): string {
  if (v >= 0.9995) return '100%';
  const p = v * 100;
  return `${new Intl.NumberFormat(getLocale() === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: p >= 99 ? 1 : 0 }).format(Math.floor(p * 10) / 10)}%`;
}

function latencyText(ms: number): string {
  return `${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`;
}

/**
 * The touch card's single line: "3.840/s · lat. 42 ms". The engine has a mean latency per node,
 * not a p99, so the line says "lat." (CANVAS-V2 §5).
 */
export function cardLine(
  stats: Pick<NodeLiveStats, 'inRps' | 'outRps'> | null,
  latencyMs: number | null,
  source = false,
): string {
  const { rps, latency } = cardLineParts(stats, latencyMs, source);
  return latency == null ? rps : `${rps} · ${t('node.line.lat')} ${latency}`;
}

/** The card's compact line in two pieces that never split inside: throughput, then latency (its own row when they do not fit). */
export function cardLineParts(
  stats: Pick<NodeLiveStats, 'inRps' | 'outRps'> | null,
  latencyMs: number | null,
  source = false,
): { rps: string; latency: string | null } {
  const rps = stats ? `${formatCount(source ? stats.outRps : stats.inRps)}/s` : '—';
  return { rps, latency: source || latencyMs == null ? null : latencyText(latencyMs) };
}

export function createNodeCard(node: ComponentNode, callbacks: NodeCardCallbacks): NodeCardHandle {
  injectNodeCardStyles();
  const meta = getComponentMeta(node.type);
  const rarity = CATEGORY_RARITY[meta.category];

  const root = document.createElement('div');
  root.className = 'sdq-node';
  root.dataset.nodeId = node.id;
  root.dataset.testid = `blueprint-node-${node.id}`;
  root.dataset.rarity = rarity;
  root.dataset.category = meta.category;
  root.style.left = `${node.position.x}px`;
  root.style.top = `${node.position.y}px`;

  const handleIn = document.createElement('div');
  handleIn.className = 'sdq-node__handle sdq-node__handle--in';
  handleIn.dataset.handle = 'in';
  const handleOut = document.createElement('div');
  handleOut.className = 'sdq-node__handle sdq-node__handle--out';
  handleOut.dataset.handle = 'out';

  const head = document.createElement('div');
  head.className = 'sdq-node__head';
  const socket = document.createElement('div');
  socket.className = 'sdq-node__socket';
  socket.append(runeIcon(node.type));
  const textCol = document.createElement('div');
  textCol.className = 'sdq-node__text';
  const nameRow = document.createElement('div');
  nameRow.className = 'sdq-node__name';
  const labelEl = document.createElement('div');
  labelEl.className = 'sdq-node__label';
  labelEl.dataset.testid = 'node-label';
  const repsBadge = document.createElement('span');
  repsBadge.className = 'sdq-node__reps';
  repsBadge.setAttribute('data-testid', `node-reps-${node.id}`);
  nameRow.append(labelEl, repsBadge);
  const typeEl = document.createElement('div');
  typeEl.className = 'sdq-node__type';
  typeEl.dataset.testid = 'node-rarity';
  textCol.append(nameRow, typeEl);
  head.append(socket, textCol);

  const hp = document.createElement('div');
  hp.className = 'sdq-node__hp';
  hp.setAttribute('data-testid', `node-hp-${node.id}`);
  hp.setAttribute('role', 'meter');
  hp.setAttribute('aria-valuemin', '0');
  hp.setAttribute('aria-valuemax', '100');
  hp.hidden = true;
  const hpBar = document.createElement('span');
  hpBar.className = 'sdq-node__hp-bar';
  const hpGhost = document.createElement('s');
  const hpFill = document.createElement('i');
  hpBar.append(hpGhost, hpFill);
  const hpNum = document.createElement('span');
  hpNum.className = 'sdq-node__hp-num';
  hp.append(hpBar, hpNum);
  let hpShown: number | null = null;
  let hpHitTimer = 0;

  const tagsEl = document.createElement('div');
  tagsEl.className = 'sdq-node__tags';
  tagsEl.setAttribute('data-testid', `node-tags-${node.id}`);

  const chaosBadge = document.createElement('div');
  chaosBadge.className = 'sdq-node__flag sdq-node__flag--chaos';
  chaosBadge.setAttribute('data-testid', `node-chaos-${node.id}`);
  chaosBadge.setAttribute('role', 'status');
  chaosBadge.hidden = true;

  const loadLabel = document.createElement('div');
  loadLabel.className = 'sdq-node__flag';
  loadLabel.dataset.testid = 'load-label';
  loadLabel.hidden = true;

  const metrics = document.createElement('div');
  metrics.className = 'sdq-node__metrics';
  metrics.setAttribute('data-testid', `node-metrics-${node.id}`);
  metrics.hidden = true;
  const metric = (key: string): { box: HTMLElement; label: HTMLSpanElement; value: HTMLElement } => {
    const box = document.createElement('div');
    box.className = 'sdq-node__metric';
    box.dataset.metric = key;
    const label = document.createElement('span');
    const value = document.createElement('b');
    box.append(label, value);
    metrics.append(box);
    return { box, label, value };
  };
  const mIn = metric('in');
  const mOut = metric('out');
  const mOk = metric('success');
  const mLat = metric('latency');

  const load = document.createElement('div');
  load.className = 'sdq-node__load';
  load.hidden = true;
  const msBar = document.createElement('div');
  msBar.className = 'sdq-node__ms-bar';
  msBar.dataset.testid = 'ms-bar';
  msBar.setAttribute('role', 'meter');
  msBar.setAttribute('aria-valuemin', '0');
  msBar.setAttribute('aria-valuemax', '100');
  msBar.hidden = true;
  const msFill = document.createElement('i');
  msBar.append(msFill);
  const loadText = document.createElement('span');
  loadText.className = 'sdq-node__load-text';
  loadText.setAttribute('data-testid', `node-load-${node.id}`);
  load.append(msBar, loadText);

  const line = document.createElement('p');
  line.className = 'sdq-node__line';
  line.setAttribute('data-testid', `node-line-${node.id}`);
  line.hidden = true;
  const lineRps = document.createElement('span');
  const lineLat = document.createElement('span');
  lineLat.className = 'sdq-node__lat';
  const lineSep = document.createElement('span');
  lineSep.className = 'sdq-node__sep';
  lineSep.textContent = '\u00a0·\u00a0';
  const lineLatText = document.createElement('span');
  lineLat.append(lineSep, lineLatText);
  line.append(lineRps, lineLat);

  const loadReason = document.createElement('p');
  loadReason.className = 'sdq-node__load-reason';
  loadReason.dataset.testid = 'load-reason';
  loadReason.hidden = true;

  const footer = document.createElement('div');
  footer.className = 'sdq-node__footer';
  footer.setAttribute('data-testid', `node-footer-${node.id}`);
  const stepper = document.createElement('div');
  stepper.className = 'sdq-node__stepper';
  stepper.setAttribute('role', 'group');
  const minus = document.createElement('button');
  minus.type = 'button';
  minus.className = 'sdq-node__rep-btn';
  minus.textContent = '−';
  const repsLabel = document.createElement('span');
  repsLabel.dataset.testid = `replicas-${node.id}`;
  const plus = document.createElement('button');
  plus.type = 'button';
  plus.className = 'sdq-node__rep-btn';
  plus.textContent = '+';
  stepper.append(minus, repsLabel, plus);
  const actions = document.createElement('div');
  actions.className = 'sdq-node__actions';
  const tipBtn = document.createElement('button');
  tipBtn.type = 'button';
  tipBtn.className = 'sdq-node__tip';
  tipBtn.setAttribute('data-testid', `node-tip-${node.id}`);
  tipBtn.textContent = 'i';
  tipBtn.hidden = true;
  const details = document.createElement('button');
  details.type = 'button';
  details.className = 'sdq-node__details';
  details.setAttribute('data-testid', `node-details-${node.id}`);
  details.setAttribute('aria-keyshortcuts', 'Enter');
  details.append(uiIcon('gear'));
  actions.append(tipBtn, details);
  footer.append(stepper, actions);

  const tipBubble = document.createElement('div');
  tipBubble.className = 'sdq-node__tip-bubble';
  tipBubble.setAttribute('data-testid', `node-tip-bubble-${node.id}`);
  tipBubble.setAttribute('role', 'status');
  tipBubble.hidden = true;

  root.append(handleIn, handleOut, chaosBadge, loadLabel, hp, head, tagsEl, metrics, line, load, loadReason, tipBubble, footer);

  let latestNode = node;
  let lastPressure: Parameters<NodeCardHandle['setPressure']> = [null];

  const applyChromeLabels = (): void => {
    minus.setAttribute('aria-label', t('canvas.aria.decReplicas'));
    plus.setAttribute('aria-label', t('canvas.aria.incReplicas'));
    stepper.setAttribute('aria-label', t('component.replicas'));
    details.setAttribute('aria-label', t('canvas.aria.config'));
    details.title = `${t('canvas.aria.config')} (Enter)`;
    mIn.label.textContent = t('node.metric.in');
    mOut.label.textContent = t('node.metric.out');
    mOk.label.textContent = t('node.metric.success');
    mLat.label.textContent = t('node.metric.latency');
    if (hpShown !== null) hp.setAttribute('aria-label', tReplace('node.hp', { n: hpShown }));
  };

  const setHealth = (value: number | null): void => {
    if (value === null) {
      hp.hidden = true;
      hpShown = null;
      return;
    }
    const n = Math.round(value * 100);
    if (hpShown !== null && n < hpShown) {
      window.clearTimeout(hpHitTimer);
      hp.removeAttribute('data-hit');
      void hp.offsetWidth;
      hp.setAttribute('data-hit', '');
      hpHitTimer = window.setTimeout(() => hp.removeAttribute('data-hit'), 400);
    }
    hp.hidden = false;
    hpShown = n;
    hp.dataset.hp = String(n);
    hp.dataset.tone = healthTone(value);
    hpFill.style.width = `${n}%`;
    hpGhost.style.width = `${n}%`;
    hpNum.textContent = String(n);
    hp.setAttribute('aria-valuenow', String(n));
    hp.setAttribute('aria-label', tReplace('node.hp', { n }));
  };

  const sync = (n: ComponentNode): void => {
    latestNode = n;
    applyChromeLabels();
    const reps = n.replicas ?? 1;
    root.style.left = `${n.position.x}px`;
    root.style.top = `${n.position.y}px`;
    labelEl.textContent = n.label;
    labelEl.title = n.label;
    repsBadge.textContent = `×${formatCount(reps)}`;
    repsBadge.setAttribute('aria-label', tReplace('node.replicasAria', { n: reps }));
    typeEl.textContent = nodeTypeLine(n);
    repsLabel.textContent = `×${formatCount(reps)}`;
    minus.disabled = reps <= 1;
    const tags = cardTags(n);
    tagsEl.replaceChildren(
      ...tags.map((text) => {
        const tag = document.createElement('span');
        tag.className = 'sdq-node__tag';
        tag.textContent = text;
        return tag;
      }),
    );
    tagsEl.hidden = tags.length === 0 || !metrics.hidden;
    if (n.config?.kind === 'sql_db' || n.config?.kind === 'nosql_db' || n.type === 'sql_db' || n.type === 'nosql_db') {
      tipBtn.hidden = false;
      tipBtn.setAttribute('aria-label', t('chaos.replicaTip'));
      tipBubble.textContent = t('chaos.replicaTip');
    } else {
      tipBtn.hidden = true;
      tipBubble.hidden = true;
    }
  };
  sync(node);

  const setPressure: NodeCardHandle['setPressure'] = (level, latencyMs = null, reason = null, stats = null) => {
    lastPressure = [level, latencyMs, reason, stats];
    root.classList.remove('sdq-node--pressure-warn', 'sdq-node--pressure-hot');
    loadLabel.classList.remove('sdq-node__flag--hot', 'sdq-node__flag--warn', 'sdq-node__load-label--hot', 'sdq-node__load-label--warn');
    msBar.classList.remove('sdq-node__ms-bar--ok', 'sdq-node__ms-bar--warn', 'sdq-node__ms-bar--hot');

    if (level === null) {
      loadLabel.hidden = true;
      loadLabel.textContent = '';
      loadLabel.removeAttribute('title');
      loadReason.hidden = true;
      loadReason.textContent = '';
      metrics.hidden = true;
      line.hidden = true;
      line.removeAttribute('title');
      load.hidden = true;
      msBar.hidden = true;
      loadText.textContent = '';
      tagsEl.hidden = tagsEl.childElementCount === 0;
      setHealth(null);
      return;
    }

    const util = stats?.utilization ?? null;
    const utilText = util != null ? pct(util) : '';
    if (level === 'warn' || level === 'hot') {
      root.classList.add(`sdq-node--pressure-${level}`);
      loadLabel.hidden = false;
      loadLabel.classList.add(`sdq-node__flag--${level}`, `sdq-node__load-label--${level}`);
      const word = t(level === 'hot' ? 'node.flag.hot' : 'node.flag.warn');
      loadLabel.textContent = utilText ? `${word} · ${utilText}` : word;
    } else {
      loadLabel.hidden = true;
      loadLabel.textContent = '';
      loadLabel.removeAttribute('title');
    }

    const reasonText = reason?.trim() ?? '';
    if ((level === 'warn' || level === 'hot') && reasonText) {
      loadReason.hidden = false;
      loadReason.textContent = reasonText;
      loadLabel.title = reasonText;
    } else {
      loadReason.hidden = true;
      loadReason.textContent = '';
    }

    tagsEl.hidden = true;
    metrics.hidden = false;
    const source = stats?.source ?? false;
    setHealth(
      stats && !source
        ? nodeHealth({ utilization: stats.utilization, refused: stats.refused, failing: stats.failing, down: root.dataset.chaos === 'down' })
        : null,
    );
    mIn.box.hidden = source;
    mOk.box.hidden = source;
    mLat.box.hidden = source;
    mOut.box.classList.toggle('sdq-node__metric--wide', source);
    mOut.label.textContent = t(source ? 'node.metric.origin' : 'node.metric.out');
    mIn.value.textContent = stats ? formatCount(stats.inRps) : '—';
    mOut.value.textContent = stats ? formatCount(stats.outRps) : '—';
    mOk.value.textContent = stats ? successText(stats.success) : '—';
    mOk.value.dataset.tone = stats && stats.success < 0.99 ? 'hot' : '';
    mLat.value.textContent = latencyMs != null ? latencyText(latencyMs) : '—';
    mLat.value.dataset.tone = level === 'hot' ? 'hot' : level === 'warn' ? 'warn' : '';

    line.hidden = false;
    const parts = cardLineParts(stats, latencyMs, source);
    lineRps.textContent = parts.rps;
    lineLatText.textContent = parts.latency ?? '';
    lineLat.hidden = parts.latency == null;
    line.title = cardLine(stats, latencyMs, source);
    line.dataset.tone = level === 'hot' ? 'hot' : level === 'warn' ? 'warn' : '';
    load.hidden = source;
    msBar.hidden = source;
    msBar.classList.add(`sdq-node__ms-bar--${level}`);
    const width = util != null ? Math.max(0, Math.min(100, util * 100)) : 0;
    msFill.style.width = `${width}%`;
    msBar.setAttribute('aria-valuenow', String(Math.round(width)));
    msBar.setAttribute('aria-label', t('node.metric.load'));
    const notes: string[] = [];
    if (stats && stats.refused >= 0.005) notes.push(tReplace('node.note.refused', { n: pct(stats.refused) }));
    if (stats && stats.failing >= 0.005) notes.push(tReplace('node.note.failing', { n: pct(stats.failing) }));
    loadText.textContent = [utilText, ...notes].filter(Boolean).join(' · ');
    msBar.title = latencyMs != null ? latencyText(latencyMs) : '';
    msBar.dataset.latency = latencyMs != null ? String(latencyMs) : '';
  };

  const onLocaleChange = (): void => {
    sync(latestNode);
    setPressure(...lastPressure);
  };
  if (typeof window !== 'undefined') {
    window.addEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
  }

  root.addEventListener('pointerdown', (ev) => {
    const el = ev.target as HTMLElement;
    if (el.closest('.sdq-node__rep-btn') || el.closest('.sdq-node__details') || el.closest('.sdq-node__tip')) {
      return;
    }
    if (el.dataset.handle === 'out' || el.closest('[data-handle="out"]')) {
      ev.preventDefault();
      ev.stopPropagation();
      callbacks.onOutHandleDown(node.id, ev);
      return;
    }
    ev.preventDefault();
    callbacks.onSelect(node.id);
    callbacks.onDragStart(node.id, ev);
  });

  minus.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const current = latestNode.replicas ?? 1;
    callbacks.onReplicasChange(node.id, Math.max(1, current - 1));
  });
  plus.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const current = latestNode.replicas ?? 1;
    callbacks.onReplicasChange(node.id, current + 1);
  });
  details.addEventListener('click', (ev) => {
    ev.stopPropagation();
    callbacks.onOpenDetails?.(node.id);
  });
  tipBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    tipBubble.hidden = !tipBubble.hidden;
    tipBubble.textContent = t('chaos.replicaTip');
  });

  return {
    root,
    setSelected(selected) {
      root.classList.toggle('sdq-node--selected', selected);
      root.setAttribute('aria-selected', String(selected));
      if (!selected) tipBubble.hidden = true;
    },
    setChaos(state) {
      root.classList.toggle('sdq-node--chaos', state !== null);
      if (!state) {
        delete root.dataset.chaos;
        delete root.dataset.chaosTarget;
        chaosBadge.hidden = true;
        chaosBadge.textContent = '';
        return;
      }
      root.dataset.chaos = state.severity;
      root.dataset.chaosTarget = String(state.target);
      chaosBadge.hidden = false;
      chaosBadge.textContent = state.target
        ? t('node.flag.target')
        : `${t(`chaos.node.${state.severity}`)} · ${state.eventLabel}`;
      chaosBadge.title = `${t(`chaos.node.${state.severity}`)} · ${state.eventLabel}`;
    },
    setPressure,
    sync,
    destroy() {
      if (typeof window !== 'undefined') {
        window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
      }
      root.remove();
    },
  };
}

export function buildNewNode(
  type: ComponentType,
  position: { x: number; y: number },
  id: string,
): ComponentNode {
  const meta = getComponentMeta(type);
  const config = defaultConfigForType(type);
  return {
    id,
    type,
    label: meta.label,
    replicas: 1,
    position: { x: position.x, y: position.y },
    ...(config ? { config } : {}),
  };
}
