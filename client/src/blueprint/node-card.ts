import {
  defaultConfigForType,
  getComponentMeta,
  type AccessPattern,
  type ComponentNode,
  type ComponentType,
  type DbTopologyRole,
  type PressureLevel,
} from '@sdq/shared';
import { LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { CATEGORY_RARITY } from '../theme/tokens';
import { runeIcon } from '../theme/runes';


export interface NodeCardCallbacks {
  onSelect(id: string): void;
  onReplicasChange(id: string, replicas: number): void;
  onDragStart(id: string, ev: PointerEvent): void;
  onOutHandleDown(id: string, ev: PointerEvent): void;
  onOpenDetails?(id: string): void;
  onDelete?(id: string): void;
}

export interface NodeChaosState {
  eventLabel: string;
  severity: 'down' | 'degraded';
  target: boolean;
}

export interface NodeCardHandle {
  root: HTMLElement;
  setSelected(selected: boolean): void;
  setPressure(level: PressureLevel | null, latencyMs?: number | null, reason?: string | null): void;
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
      min-width: 160px;
      max-width: 240px;
      background: var(--g-crypt);
      border: 1px solid color-mix(in srgb, var(--rc) 50%, var(--g-line-iron));
      border-radius: var(--g-r-panel);
      color: var(--sdq-text);
      font-family: var(--g-font-body);
      font-size: 13px;
      cursor: grab;
      user-select: none;
      -webkit-user-select: none;
      touch-action: none;
      z-index: 2;
    }
    .sdq-node[data-rarity="magic"] { --rc: var(--g-magic); }
    .sdq-node[data-rarity="rare"] { --rc: var(--g-rare); }
    .sdq-node[data-rarity="unique"] { --rc: var(--g-unique); }
    .sdq-node--selected {
      outline: 2px solid var(--g-arcane-hi);
      outline-offset: 2px;
    }
    .sdq-node--pressure-warn { border-color: var(--g-warn); }
    .sdq-node--pressure-hot { border-color: var(--g-hot); box-shadow: 0 0 0 1px var(--g-hot); }
    .sdq-node--chaos { border-color: var(--g-hot); }
    .sdq-node--chaos::after {
      content: "";
      position: absolute;
      inset: -6px;
      border: 1px dashed var(--g-hot);
      border-radius: 6px;
      pointer-events: none;
    }
    .sdq-node--chaos[data-chaos="down"] { opacity: 0.72; filter: grayscale(0.6); }
    .sdq-node__chaos {
      margin: 0 8px 4px;
      padding: 3px 6px;
      border-radius: var(--g-r-ctl);
      border: 1px solid var(--g-hot);
      background: var(--g-hot-night);
      color: var(--g-hot);
      font: 700 12px/1.3 var(--g-font-body);
      text-align: center;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .sdq-node__load-label {
      font: 700 12px/1.2 var(--g-font-body);
      text-align: center;
      padding: 2px 6px 0;
    }
    .sdq-node__load-label--hot { color: var(--sdq-danger); }
    .sdq-node__load-label--warn { color: var(--sdq-warning); }
    .sdq-node__load-reason {
      font: 500 12px/1.3 var(--g-font-body);
      white-space: normal;
      overflow-wrap: anywhere;
      letter-spacing: 0;
      text-align: center;
      padding: 0 8px 2px;
      color: var(--sdq-text-muted);
    }
    .sdq-node__ms-bar {
      display: block;
      margin: 4px 10px 6px;
      height: 16px;
      border-radius: 1px;
      font: 600 11px/16px var(--g-font-mono);
      text-align: center;
      color: var(--sdq-bg);
    }
    .sdq-node__ms-bar--ok { background: var(--sdq-success); }
    .sdq-node__ms-bar--warn { background: var(--sdq-warning); }
    .sdq-node__ms-bar--hot { background: var(--sdq-danger); color: var(--sdq-bg); }
    .sdq-node__body { padding: 10px 10px 6px; display: flex; gap: 8px; align-items: center; }
    .sdq-node__socket {
      width: 34px; height: 34px; flex: none; display: grid; place-items: center;
      border-radius: 50%; background: var(--g-abyss); color: var(--rc);
      border: 1px solid color-mix(in srgb, var(--rc) 50%, transparent);
    }
    .sdq-node__socket svg { width: 24px; height: 24px; }
    .sdq-node__text { flex: 1; min-width: 0; display: grid; gap: 1px; }
    .sdq-node__label { font: 700 14px/1.15 var(--g-font-body); color: var(--rc); overflow-wrap: anywhere; }
    .sdq-node__type { font: 400 12px/1.2 var(--g-font-body); color: var(--g-dust); }
    .sdq-node__badge {
      font: 500 11px var(--g-font-mono); color: var(--g-ash); border: 1px solid var(--g-line-iron);
      padding: 2px 6px; border-radius: var(--g-r-ctl);
    }
    /* Semantic zoom (B3b): below 60% the card keeps rune, name and load, in type big enough to read. */
    .sdq-blueprint--far .sdq-node__type,
    .sdq-blueprint--far .sdq-node__badge,
    .sdq-blueprint--far .sdq-node__footer,
    .sdq-blueprint--far .sdq-node__details,
    .sdq-blueprint--far .sdq-node__tip,
    .sdq-blueprint--far .sdq-node__load-reason { display: none !important; }
    /* Fixed width under the 220 px column step of the reference layouts, so dense graphs keep a gap. */
    .sdq-blueprint--far .sdq-node { width: 188px; min-width: 0; max-width: 188px; }
    .sdq-blueprint--far .sdq-node__label {
      font-size: 20px; line-height: 1.1; overflow-wrap: normal;
      display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
    }
    .sdq-blueprint--far .sdq-node__socket { width: 44px; height: 44px; }
    .sdq-blueprint--far .sdq-node__socket svg { width: 30px; height: 30px; }
    .sdq-blueprint--far .sdq-node__ms-bar { height: 28px; font-size: 18px; line-height: 28px; margin: 6px 10px 10px; }
    .sdq-blueprint--far .sdq-node__load-label { font-size: 18px; }
    .sdq-node__footer {
      display: flex; align-items: center; justify-content: center; gap: 6px;
      padding: 6px 8px 8px; border-top: 1px solid var(--sdq-border);
      white-space: nowrap;
    }
    .sdq-node__footer span { font: 600 12px var(--g-font-mono); }
    .sdq-node__rep-btn {
      width: 28px; height: 28px; border-radius: var(--g-r-ctl); border: 1px solid var(--sdq-border-strong);
      background: var(--sdq-bg-surface); color: var(--sdq-text); cursor: pointer; font-weight: 700;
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
    .sdq-node__handle::after {
      content: "";
      position: absolute;
      inset: -10px;
    }
    .sdq-node__delete {
      display: inline-flex;
      visibility: hidden;
      align-items: center;
      justify-content: center;
      min-width: 36px;
      min-height: 36px;
      margin-left: 4px;
      border-radius: var(--sdq-radius-sm);
      border: 1px solid var(--sdq-danger);
      background: var(--g-hot-night);
      color: var(--sdq-danger);
      cursor: pointer;
      font-size: 14px;
      font-weight: 700;
    }
    .sdq-node__details {
      display: inline-flex;
      visibility: hidden;
      align-items: center;
      justify-content: center;
      min-width: 28px;
      min-height: 28px;
      margin-left: auto;
      padding: 0;
      border-radius: var(--sdq-radius-sm);
      border: 1px solid var(--sdq-border-strong);
      background: var(--sdq-bg-surface);
      color: var(--sdq-text-muted);
      cursor: pointer;
      touch-action: manipulation;
    }
    .sdq-node__details svg {
      width: 14px;
      height: 14px;
      display: block;
      pointer-events: none;
    }
    .sdq-node__details:hover {
      color: var(--sdq-accent);
      border-color: var(--sdq-accent-border);
    }
    .sdq-node__tip {
      display: none;
      align-items: center;
      justify-content: center;
      min-width: 28px;
      min-height: 28px;
      border-radius: 50%;
      border: 1px solid var(--sdq-border-strong);
      background: var(--sdq-bg-surface);
      color: var(--sdq-accent);
      cursor: pointer;
      touch-action: manipulation;
      font: 700 11px var(--sdq-font-mono);
      padding: 0;
    }
    .sdq-node__tip-bubble {
      position: absolute;
      left: 8px;
      right: 8px;
      bottom: calc(100% + 6px);
      z-index: 5;
      padding: 8px;
      border-radius: var(--g-r-panel);
      border: 1px solid var(--sdq-border);
      background: var(--g-crypt);
      color: var(--sdq-text);
      font-size: 12px;
      line-height: 1.35;
      box-shadow: var(--sdq-shadow);
    }
    .sdq-node__tip:not([hidden]) {
      display: inline-flex;
      visibility: hidden;
    }
    .sdq-node--selected .sdq-node__delete,
    .sdq-node--selected .sdq-node__details,
    .sdq-node--selected .sdq-node__tip:not([hidden]) {
      display: inline-flex;
      visibility: visible;
    }
  `;
  document.head.append(style);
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

  const body = document.createElement('div');
  body.className = 'sdq-node__body';
  const socket = document.createElement('div');
  socket.className = 'sdq-node__socket';
  socket.append(runeIcon(node.type));
  const textCol = document.createElement('div');
  textCol.className = 'sdq-node__text';
  const labelEl = document.createElement('div');
  labelEl.className = 'sdq-node__label';
  const typeEl = document.createElement('div');
  typeEl.className = 'sdq-node__type';
  typeEl.dataset.testid = 'node-rarity';
  textCol.append(labelEl, typeEl);
  const badgeEl = document.createElement('div');
  badgeEl.className = 'sdq-node__badge';
  badgeEl.hidden = true;
  body.append(socket, textCol, badgeEl);

  const chaosBadge = document.createElement('div');
  chaosBadge.className = 'sdq-node__chaos';
  chaosBadge.setAttribute('data-testid', `node-chaos-${node.id}`);
  chaosBadge.setAttribute('role', 'status');
  chaosBadge.hidden = true;

  const loadLabel = document.createElement('div');
  loadLabel.className = 'sdq-node__load-label';
  loadLabel.dataset.testid = 'load-label';
  loadLabel.hidden = true;

  const loadReason = document.createElement('div');
  loadReason.className = 'sdq-node__load-reason';
  loadReason.dataset.testid = 'load-reason';
  loadReason.hidden = true;

  const msBar = document.createElement('div');
  msBar.className = 'sdq-node__ms-bar';
  msBar.dataset.testid = 'ms-bar';
  msBar.hidden = true;

  const footer = document.createElement('div');
  footer.className = 'sdq-node__footer';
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
  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'sdq-node__delete';
  del.setAttribute('data-testid', `node-delete-${node.id}`);
  del.textContent = '×';
  const details = document.createElement('button');
  details.type = 'button';
  details.className = 'sdq-node__details';
  details.setAttribute('data-testid', `node-details-${node.id}`);
  details.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h8"/><path d="M8 9h2"/></svg>';
  const tipBtn = document.createElement('button');
  tipBtn.type = 'button';
  tipBtn.className = 'sdq-node__tip';
  tipBtn.setAttribute('data-testid', `node-tip-${node.id}`);
  tipBtn.textContent = 'i';
  tipBtn.hidden = true;

  const tipBubble = document.createElement('div');
  tipBubble.className = 'sdq-node__tip-bubble';
  tipBubble.setAttribute('data-testid', `node-tip-bubble-${node.id}`);
  tipBubble.setAttribute('role', 'status');
  tipBubble.hidden = true;

  footer.append(minus, repsLabel, plus, tipBtn, details, del);

  root.append(handleIn, handleOut, body, chaosBadge, loadLabel, loadReason, msBar, tipBubble, footer);

  let latestNode = node;

  const applyChromeLabels = (): void => {
    minus.setAttribute('aria-label', t('canvas.aria.decReplicas'));
    plus.setAttribute('aria-label', t('canvas.aria.incReplicas'));
    del.setAttribute('aria-label', t('canvas.aria.delete'));
    details.setAttribute('aria-label', t('canvas.aria.config'));
    details.setAttribute('title', t('canvas.aria.config'));
  };

  const badgeTextForDb = (
    accessPattern: AccessPattern,
    topologyRole: DbTopologyRole,
    shardSuffix?: string,
  ): string => {
    const parts: string[] = [];
    if (accessPattern !== 'read_write') {
      parts.push(t(`config.badge.${accessPattern}`));
    } else if (topologyRole !== 'primary' && !shardSuffix) {
      parts.push(t('config.badge.read_write'));
    }
    if (topologyRole === 'replica') {
      parts.push(t('config.badge.replica'));
    } else if (topologyRole === 'standalone') {
      parts.push(t('config.badge.standalone'));
    }
    if (shardSuffix) {
      parts.unshift(shardSuffix);
    }
    return parts.join('·');
  };

  const sync = (n: ComponentNode): void => {
    latestNode = n;
    applyChromeLabels();
    const reps = n.replicas ?? 1;
    root.style.left = `${n.position.x}px`;
    root.style.top = `${n.position.y}px`;
    const suffix = n.type === 'app_server' && reps > 1 ? ` x${reps}` : '';
    labelEl.textContent = `${n.label}${suffix}`;
    typeEl.textContent = `${t(`category.${meta.category}`)} · ${t(`rarity.${rarity}`)}`;
    repsLabel.textContent = tReplace('canvas.reps', { n: reps });

    const cfg = n.config;
    if (cfg?.kind === 'sql_db') {
      const nonDefaultAccess = cfg.accessPattern !== 'read_write';
      const nonDefaultRole = cfg.topologyRole !== 'primary';
      const multiShard = cfg.shardCount > 1;
      if (multiShard || nonDefaultAccess || nonDefaultRole) {
        badgeEl.hidden = false;
        badgeEl.textContent = badgeTextForDb(
          cfg.accessPattern,
          cfg.topologyRole,
          multiShard ? `${cfg.shardCount}sh` : undefined,
        );
      } else {
        badgeEl.hidden = true;
      }
    } else if (cfg?.kind === 'nosql_db') {
      const nonDefaultAccess = cfg.accessPattern !== 'read_write';
      const nonDefaultRole = cfg.topologyRole !== 'primary';
      if (nonDefaultAccess || nonDefaultRole) {
        badgeEl.hidden = false;
        badgeEl.textContent = badgeTextForDb(cfg.accessPattern, cfg.topologyRole);
      } else {
        badgeEl.hidden = true;
      }
    } else {
      badgeEl.hidden = true;
    }
    if (cfg?.kind === 'sql_db' || cfg?.kind === 'nosql_db' || n.type === 'sql_db' || n.type === 'nosql_db') {
      tipBtn.hidden = false;
      tipBubble.textContent = t('chaos.replicaTip');
    } else {
      tipBtn.hidden = true;
      tipBubble.hidden = true;
    }
  };
  sync(node);

  const onLocaleChange = (): void => {
    sync(latestNode);
  };
  if (typeof window !== 'undefined') {
    window.addEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
  }

  root.addEventListener('pointerdown', (ev) => {
    const t = ev.target as HTMLElement;
    if (
      t.closest('.sdq-node__rep-btn') ||
      t.closest('.sdq-node__delete') ||
      t.closest('.sdq-node__details') ||
      t.closest('.sdq-node__tip')
    ) {
      return;
    }
    if (t.dataset.handle === 'out' || t.closest('[data-handle="out"]')) {
      ev.preventDefault();
      ev.stopPropagation();
      callbacks.onOutHandleDown(node.id, ev);
      return;
    }
    if (t.dataset.handle === 'in' || t.closest('[data-handle="in"]')) {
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
  del.addEventListener('click', (ev) => {
    ev.stopPropagation();
    callbacks.onDelete?.(node.id);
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
      chaosBadge.textContent = `${t(`chaos.node.${state.severity}`)} · ${state.eventLabel}`;
    },
    setPressure(level, latencyMs = null, reason = null) {
      root.classList.remove('sdq-node--pressure-warn', 'sdq-node--pressure-hot');
      loadLabel.classList.remove('sdq-node__load-label--hot', 'sdq-node__load-label--warn');
      msBar.classList.remove('sdq-node__ms-bar--ok', 'sdq-node__ms-bar--warn', 'sdq-node__ms-bar--hot');

      if (level === null) {
        loadLabel.hidden = true;
        loadLabel.textContent = '';
        loadLabel.removeAttribute('title');
        loadReason.hidden = true;
        loadReason.textContent = '';
        msBar.hidden = true;
        msBar.textContent = '';
        return;
      }

      if (level === 'warn') {
        root.classList.add('sdq-node--pressure-warn');
        loadLabel.hidden = false;
        loadLabel.textContent = 'QUEUEING';
        loadLabel.classList.add('sdq-node__load-label--warn');
      } else if (level === 'hot') {
        root.classList.add('sdq-node--pressure-hot');
        loadLabel.hidden = false;
        loadLabel.textContent = 'BOTTLENECK';
        loadLabel.classList.add('sdq-node__load-label--hot');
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
        if (level === 'ok') {
          loadLabel.removeAttribute('title');
        }
      }

      msBar.hidden = false;
      msBar.classList.add(`sdq-node__ms-bar--${level}`);
      msBar.textContent = latencyMs != null ? `${latencyMs < 10 ? latencyMs.toFixed(1) : Math.round(latencyMs)}ms` : '';
    },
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
