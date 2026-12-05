import {
  assessConnectionPair,
  applySimulationChange,
  DEFAULT_SIMULATION,
  evaluateSimulation,
  getComponentMeta,
  getChaosEvent,
  normalizeGraph,
  resolveChaosEffects,
  type ArchitectureGraph,
  type ChaosContext,
  type ComponentConfig,
  type ComponentNode,
  type ComponentType,
  type ConnectionEdge,
  type ConnectionPairStatus,
  type PressureLevel,
  type SimulationSettings,
} from '@sdq/shared';
import { createGraphHistory } from '../canvas/history';
import { chromeIcon } from '../theme/ui-glyphs';
import { t, tReplace } from '../i18n/t';
import { showAppNotice } from '../ui/app-notice';
import { getLocale, LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { PALETTE_DROP_EVENT, type PaletteDropDetail } from '../ui/palette';
import { getGameState } from '../test-hook';
import { getSession, setGraph as setSessionGraph } from '../session/session-store';
import { buildNewNode, createNodeCard, type NodeCardHandle } from './node-card';
import { mountConfigPopover } from './config-popover';
import { mountConnectionIntentPopover } from './connection-intent-popover';
import {
  clearDbIntentRole,
  defaultLabelForDestination,
  rememberDbIntentRole,
  shortLabelForIntentId,
  type ConnectionIntentId,
} from './connection-intents';
import { createSvgEdgeLayer, type EdgeEndpoints } from './svg-edges';
import { NODE_BOX, edgeAnchors, findFreePosition, fitTransform, type Box } from './layout';

export interface BlueprintCanvas {
  root: HTMLElement;
  getGraph(): ArchitectureGraph;
  setGraph(graph: ArchitectureGraph): void;
  updateSimulation(partial: Partial<SimulationSettings>): void;
  resetHistory(): void;
  setShortcutsEnabled(enabled: boolean): void;
  refreshPressures(): void;
  undo(): boolean;
  redo(): boolean;
  /** Zoom by a step (+0.1 / −0.1), clamped to 0.4–2. */
  zoomBy(delta: number): void;
  getZoom(): number;
  /** Pan/zoom so the whole drawing fits the visible canvas ("Enquadrar"). */
  fitToView(): void;
  /** Called whenever pan/zoom changes (dock shows the % readout). */
  onViewChange(listener: (zoom: number) => void): () => void;
  /** Zoom to `scale` keeping the world point under (clientX, clientY) still (wheel, pinch). */
  zoomAt?(scale: number, clientX: number, clientY: number): void;
  /** Current view in canvas pixels and world units, for the minimap. */
  getView?(): CanvasView;
  /** Pan so the world point (x, y) sits at the center of the canvas. */
  centerOn?(x: number, y: number): void;
  /** Lock: navigation only — no moving cards, no new edges, no drops, no deletes. */
  setLocked?(locked: boolean): void;
  isLocked?(): boolean;
  /** Called when the selected node changes (Componente tab). */
  onSelectionChange?(listener: (nodeId: string | null) => void): () => void;
  getSelectedNodeId?(): string | null;
  setNodeReplicas?(id: string, replicas: number): void;
  deleteNode?(id: string): void;
  openNodeConfig?(id: string): void;
  /** Desktop: the gear and Enter open the config in the side Inspector instead of the floating popover. */
  setConfigHandler?(handler: ((id: string) => void) | null): void;
  setNodeConfig?(id: string, config: ComponentConfig): void;
  setNodeNotes?(id: string, notes: string): void;
  selectNode?(id: string | null, opts?: { center?: boolean }): void;
  destroy(): void;
}

export interface CanvasView {
  scale: number;
  panX: number;
  panY: number;
  width: number;
  height: number;
}

export const ZOOM_MIN = 0.4;
export const ZOOM_MAX = 2;
const clampZoom = (z: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));

/** Below this zoom the cards switch to the simplified, large-type view (DESIGN 2026-12-04). */
export const SEMANTIC_ZOOM_THRESHOLD = 0.6;

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${idCounter}-${Date.now().toString(36)}`;
}

function injectBlueprintStyles(): void {
  if (document.getElementById('sdq-blueprint-styles')) {
    return;
  }
  const style = document.createElement('style');
  style.id = 'sdq-blueprint-styles';
  style.textContent = `
    .sdq-blueprint-host {
      position: absolute;
      inset: 0;
      overflow: hidden;
      touch-action: none;
      background-color: var(--sdq-canvas-bg);
      background-image:
        linear-gradient(var(--sdq-canvas-grid) 1px, transparent 1px),
        linear-gradient(90deg, var(--sdq-canvas-grid) 1px, transparent 1px);
      background-size: 32px 32px;
      z-index: 0;
    }
    .sdq-blueprint--grab, .sdq-blueprint--grab * { cursor: grab !important; }
    .sdq-blueprint--panning, .sdq-blueprint--panning * { cursor: grabbing !important; }
    .sdq-blueprint--locked .sdq-node { cursor: default; }
    .sdq-blueprint--chaos {
      box-shadow: inset 0 0 0 2px var(--g-hot);
    }
    .sdq-blueprint-world {
      position: absolute;
      left: 0;
      top: 0;
      width: 4000px;
      height: 3000px;
      transform-origin: 0 0;
    }
    .sdq-blueprint-zoom {
      position: fixed;
      left: 236px;
      bottom: 16px;
      z-index: 20;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .sdq-blueprint-zoom button {
      width: 32px; height: 32px; border-radius: var(--sdq-radius-sm);
      border: 1px solid var(--sdq-border-strong);
      background: var(--sdq-bg-elevated); color: var(--sdq-text); cursor: pointer; font-weight: 700;
      touch-action: manipulation;
    }
    .sdq-blueprint-link-hint {
      position: fixed;
      left: 50%;
      top: 72px;
      transform: translateX(-50%);
      z-index: 21;
      max-width: min(92vw, 420px);
      padding: 10px 14px;
      border-radius: var(--sdq-radius);
      background: var(--sdq-bg-elevated);
      border: 1px solid var(--sdq-accent-border);
      color: var(--sdq-text);
      font: 600 13px var(--sdq-font);
      text-align: center;
      box-shadow: 0 8px 24px rgba(0,0,0,0.35);
      pointer-events: none;
    }
    .sdq-blueprint-link-hint[hidden] {
      display: none !important;
    }
    .sdq-blueprint-history {
      position: fixed;
      left: 236px;
      bottom: 92px;
      z-index: 20;
      display: none;
      flex-direction: column;
      gap: 6px;
    }
    .sdq-blueprint-history--visible {
      display: flex;
    }
    .sdq-blueprint-history button {
      min-width: 44px;
      min-height: 44px;
      padding: 8px 12px;
      border-radius: var(--sdq-radius-sm);
      border: 1px solid var(--sdq-border-strong);
      background: var(--sdq-bg-elevated);
      color: var(--sdq-text);
      cursor: pointer;
      font: 600 13px var(--sdq-font);
      touch-action: manipulation;
    }
    .sdq-blueprint-history button:disabled {
      opacity: 0.45;
      cursor: default;
    }
  `;
  document.head.append(style);
}

function isTrafficSource(type: ComponentType): boolean {
  try {
    return getComponentMeta(type).category === 'client';
  } catch {
    return false;
  }
}

function cardBox(card: HTMLElement): Box {
  return {
    x: Number.parseFloat(card.style.left) || 0,
    y: Number.parseFloat(card.style.top) || 0,
    w: card.offsetWidth || NODE_BOX.w,
    h: card.offsetHeight || NODE_BOX.h,
  };
}

function cardAnchor(card: HTMLElement): { out: { x: number; y: number }; in: { x: number; y: number } } {
  const w = card.offsetWidth || 140;
  const h = card.offsetHeight || 70;
  const x = Number.parseFloat(card.style.left) || 0;
  const y = Number.parseFloat(card.style.top) || 0;
  return {
    out: { x: x + w, y: y + h / 2 },
    in: { x, y: y + h / 2 },
  };
}

let activeCanvas: BlueprintCanvas | null = null;

export function getActiveCanvas(): BlueprintCanvas | null {
  return activeCanvas;
}

export function mountBlueprintCanvas(host: HTMLElement): BlueprintCanvas {
  injectBlueprintStyles();

  const root = host;
  root.classList.add('sdq-blueprint-host');
  root.setAttribute('data-testid', 'blueprint-canvas');

  const world = document.createElement('div');
  world.className = 'sdq-blueprint-world';
  world.setAttribute('data-testid', 'blueprint-world');
  root.append(world);

  const edgeLayer = createSvgEdgeLayer(world, {
    onEdgeActivate: (edgeId) => {
      activateEdge(edgeId);
    },
  });
  const cards = new Map<string, NodeCardHandle>();

  let graph: ArchitectureGraph = normalizeGraph({
    nodes: [],
    edges: [],
    simulation: { ...DEFAULT_SIMULATION },
  });
  let selectedNodeId: string | null = null;
  let selectedEdgeId: string | null = null;
  let scale = 1;
  let panX = 80;
  let panY = 80;
  let linkingFrom: string | null = null;
  let dragNodeId: string | null = null;
  let dragOffset = { x: 0, y: 0 };
  let panning = false;
  let panStart = { x: 0, y: 0, panX: 0, panY: 0 };
  let locked = false;
  let spaceHeld = false;
  const touches = new Map<number, { x: number; y: number }>();
  let pinch: { dist: number; worldX: number; worldY: number; scale: number } | null = null;
  let linkGesture: {
    pointerId: number;
    x: number;
    y: number;
    moved: boolean;
  } | null = null;

  const popover = mountConfigPopover(document.body, {
    onClose: () => {
      popover.close();
      selectedNodeId = null;
      for (const card of cards.values()) {
        card.setSelected(false);
      }
      publishInteraction();
    },
    onNotesChange: (id, notes) => {
      updateNode(id, (n) => ({ ...n, implementationNotes: notes }));
    },
    onConfigChange: (id, config) => {
      updateNode(id, (n) => ({ ...n, config }));
    },
  });

  const intentPopover = mountConnectionIntentPopover(document.body, {
    onClose: () => {
      intentPopover.close();
    },
    onSelect: (edgeId, intentId) => {
      applyIntent(edgeId, intentId);
    },
    onDelete: (edgeId) => {
      clearDbIntentRole(edgeId);
      graph = {
        ...graph,
        edges: graph.edges.filter((e) => e.id !== edgeId),
      };
      if (selectedEdgeId === edgeId) {
        selectedEdgeId = null;
      }
      intentPopover.close();
      persist({ recordHistory: true });
    },
  });

  const activateEdge = (edgeId: string): void => {
    selectedEdgeId = edgeId;
    selectedNodeId = null;
    for (const card of cards.values()) {
      card.setSelected(false);
    }
    popover.close();
    const edge = graph.edges.find((e) => e.id === edgeId);
    const fromCard = cards.get(edge?.from ?? '')?.root;
    const toCard = cards.get(edge?.to ?? '')?.root;
    let anchor: { x: number; y: number } | undefined;
    if (fromCard && toCard) {
      const a = fromCard.getBoundingClientRect();
      const b = toCard.getBoundingClientRect();
      anchor = {
        x: (a.right + b.left) / 2,
        y: (a.top + a.bottom + b.top + b.bottom) / 4,
      };
    }
    intentPopover.open(edgeId, edge?.label, anchor);
    renderEdges();
    publishInteraction();
  };

  const applyIntent = (edgeId: string, intentId: ConnectionIntentId): void => {
    const short = shortLabelForIntentId(intentId);
    if (intentId === 'db-default' || intentId === 'db-origin-fallback') {
      rememberDbIntentRole(edgeId, intentId);
    }
    graph = {
      ...graph,
      edges: graph.edges.map((e) => (e.id === edgeId ? { ...e, label: short } : e)),
    };
    persist({ recordHistory: true });
    intentPopover.open(edgeId, short);
  };

  const zoomBar = document.createElement('div');
  zoomBar.className = 'sdq-blueprint-zoom';
  const zoomIn = document.createElement('button');
  zoomIn.type = 'button';
  zoomIn.textContent = '+';
  zoomIn.setAttribute('data-testid', 'canvas-zoom-in');
  const zoomOut = document.createElement('button');
  zoomOut.type = 'button';
  zoomOut.textContent = '−';
  zoomOut.setAttribute('data-testid', 'canvas-zoom-out');
  zoomBar.setAttribute('data-testid', 'canvas-zoom');
  zoomBar.append(zoomOut, zoomIn);
  root.append(zoomBar);

  const linkHint = document.createElement('div');
  linkHint.className = 'sdq-blueprint-link-hint';
  linkHint.setAttribute('data-testid', 'blueprint-link-hint');
  linkHint.hidden = true;
  linkHint.textContent = 'Toque em outro componente para conectar · Esc cancela';
  root.append(linkHint);

  const setLinking = (fromId: string | null): void => {
    linkingFrom = fromId;
    linkHint.hidden = !fromId;
    if (!fromId) {
      linkGesture = null;
      edgeLayer.setPreview(null);
    }
    publishInteraction();
  };

  const viewListeners = new Set<(zoom: number) => void>();
  /** Card size changes with semantic zoom, so edge anchors are measured again when it flips. */
  const farChange: { current: (() => void) | null } = { current: null };
  const applyTransform = (): void => {
    world.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
    const view = getGameState();
    view.canvasView = { ...view.canvasView, zoom: scale, panX, panY, locked };
    const far = scale < SEMANTIC_ZOOM_THRESHOLD;
    if (root.classList.contains('sdq-blueprint--far') !== far) {
      root.classList.toggle('sdq-blueprint--far', far);
      root.dataset.zoomLevel = far ? 'far' : 'near';
      farChange.current?.();
    }
    for (const listener of viewListeners) listener(scale);
  };
  applyTransform();

  const zoomBy = (delta: number): void => {
    scale = Math.round(clampZoom(scale + delta) * 10) / 10;
    applyTransform();
  };
  const zoomAt = (next: number, clientX: number, clientY: number): void => {
    const rect = root.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const worldX = (px - panX) / scale;
    const worldY = (py - panY) / scale;
    scale = clampZoom(next);
    panX = px - worldX * scale;
    panY = py - worldY * scale;
    applyTransform();
  };
  const onWheel = (ev: WheelEvent): void => {
    ev.preventDefault();
    if (ev.shiftKey && !ev.ctrlKey) {
      panX -= ev.deltaY || ev.deltaX;
      applyTransform();
      return;
    }
    if (!ev.ctrlKey && !ev.metaKey && ev.deltaX !== 0) {
      panX -= ev.deltaX;
      panY -= ev.deltaY;
      applyTransform();
      return;
    }
    if (ev.deltaY === 0) return;
    const step = ev.ctrlKey && Math.abs(ev.deltaY) < 40 ? Math.min(0.1, Math.abs(ev.deltaY) / 100) : 0.1;
    const next = Math.round((scale + (ev.deltaY < 0 ? step : -step)) * 100) / 100;
    zoomAt(next, ev.clientX, ev.clientY);
  };
  root.addEventListener('wheel', onWheel, { passive: false });
  zoomIn.addEventListener('click', () => zoomBy(0.1));
  zoomOut.addEventListener('click', () => zoomBy(-0.1));

  const fitToView = (): void => {
    const boxes = [...cards.values()].map((c) => cardBox(c.root));
    const rect = root.getBoundingClientRect();
    if (boxes.length === 0 || rect.width === 0 || rect.height === 0) {
      return;
    }
    const narrow = rect.width < 600;
    const next = fitTransform(boxes, { width: rect.width, height: rect.height }, narrow ? { margin: 12, minScale: 0.3 } : {});
    scale = next.scale;
    panX = next.panX;
    panY = next.panY;
    applyTransform();
  };
  const fitBtn = document.createElement('button');
  fitBtn.type = 'button';
  fitBtn.setAttribute('data-testid', 'canvas-fit');
  fitBtn.setAttribute('aria-keyshortcuts', 'F');
  const fitLabel = document.createElement('span');
  fitLabel.className = 'sdq-blueprint-fit__label';
  fitBtn.append(chromeIcon('frame'), fitLabel);
  fitBtn.addEventListener('click', fitToView);
  zoomBar.append(fitBtn);
  const labelZoomBar = (): void => {
    zoomIn.setAttribute('aria-label', t('canvas.zoomIn'));
    zoomOut.setAttribute('aria-label', t('canvas.zoomOut'));
    zoomIn.title = t('canvas.zoomIn');
    zoomOut.title = t('canvas.zoomOut');
    fitLabel.textContent = t('canvas.fit');
    fitBtn.title = t('canvas.fitHint');
  };
  labelZoomBar();
  window.addEventListener(LOCALE_CHANGE_EVENT, labelZoomBar);

  const selectionListeners = new Set<(nodeId: string | null) => void>();
  let lastSelected: string | null = null;
  const publishInteraction = (): void => {
    if (selectedNodeId !== lastSelected) {
      lastSelected = selectedNodeId;
      for (const listener of selectionListeners) listener(selectedNodeId);
    }
    const state = getGameState();
    state.canvasInteraction = {
      mode: linkingFrom ? 'linking' : dragNodeId ? 'dragging' : selectedEdgeId ? 'edgeSelected' : 'idle',
      hoverComponentId: null,
      linkingFromId: linkingFrom,
      selectedEdgeId,
      previewActive: Boolean(linkingFrom),
      reconnectEnd: null,
    };
    (state as GameStateWithPressure).pressures = lastPressures;
    (state as GameStateWithPressure).latencyMs = lastLatencyMs;
    (state as GameStateWithPressure).pressureReasons = lastPressureReasons;
  };

  let lastPressures: Record<string, PressureLevel> | null = null;
  let lastLatencyMs: Record<string, number> | null = null;
  let lastEdgeRps: Record<string, number> | null = null;
  let lastPressureReasons: Record<string, string> | null = null;

  const history = createGraphHistory();
  let historyVersion = 0;
  let wasDragging = false;
  let syncHistoryButtons = (): void => undefined;

  const persist = (options: { recordHistory?: boolean } = {}): void => {
    graph = normalizeGraph(graph);
    if (options.recordHistory) {
      history.push(graph);
      historyVersion += 1;
    }
    if (getSession()) {
      setSessionGraph(graph);
    }
    const state = getGameState();
    state.graph = graph;
    publishInteraction();
    applyPressures();
    renderEdges();
    syncHistoryButtons();
  };

  const updateNode = (
    id: string,
    fn: (n: ComponentNode) => ComponentNode,
    options: { recordHistory?: boolean } = {},
  ): void => {
    graph = {
      ...graph,
      nodes: graph.nodes.map((n) => (n.id === id ? fn(n) : n)),
    };
    const node = graph.nodes.find((n) => n.id === id);
    const card = cards.get(id);
    if (node && card) {
      card.sync(node);
    }
    persist({ recordHistory: options.recordHistory ?? true });
  };

  const applyHistorySnapshot = (next: ArchitectureGraph): void => {
    graph = normalizeGraph({ ...next, simulation: graph.simulation });
    remountCards();
    persist({ recordHistory: false });
  };

  const performUndo = (): boolean => {
    const prev = history.undo();
    if (!prev) {
      return false;
    }
    historyVersion += 1;
    applyHistorySnapshot(prev);
    return true;
  };

  const performRedo = (): boolean => {
    const next = history.redo();
    if (!next) {
      return false;
    }
    historyVersion += 1;
    applyHistorySnapshot(next);
    return true;
  };

  const historyBar = document.createElement('div');
  historyBar.className = 'sdq-blueprint-history';
  historyBar.setAttribute('data-testid', 'canvas-history');
  const undoBtn = document.createElement('button');
  undoBtn.type = 'button';
  undoBtn.setAttribute('data-testid', 'canvas-undo');
  undoBtn.textContent = t('undo.label');
  const redoBtn = document.createElement('button');
  redoBtn.type = 'button';
  redoBtn.setAttribute('data-testid', 'canvas-redo');
  redoBtn.textContent = t('redo.label');
  historyBar.append(undoBtn, redoBtn);
  root.append(historyBar);

  syncHistoryButtons = (): void => {
    historyBar.classList.add('sdq-blueprint-history--visible');
    undoBtn.title = t('undo.shortcut');
    redoBtn.title = t('redo.shortcut');
    undoBtn.disabled = !history.canUndo();
    redoBtn.disabled = !history.canRedo();
  };

  undoBtn.addEventListener('click', () => {
    performUndo();
  });
  redoBtn.addEventListener('click', () => {
    performRedo();
  });

  const applyChaosHighlight = (chaos: ChaosContext | null): void => {
    const def = chaos ? getChaosEvent(chaos.eventId) : undefined;
    root.classList.toggle('sdq-blueprint--chaos', Boolean(chaos && def && graph.nodes.length > 0));
    if (chaos && def) {
      root.dataset.chaosEvent = chaos.eventId;
    } else {
      delete root.dataset.chaosEvent;
    }
    if (!chaos || !def || graph.nodes.length === 0) {
      for (const card of cards.values()) {
        card.setChaos(null);
      }
      return;
    }
    const effects = resolveChaosEffects(normalizeGraph(graph), chaos);
    const eventLabel = getLocale() === 'pt-BR' ? def.labelPt : def.labelEn;
    for (const [id, card] of cards) {
      const capacity = effects.capacityMultiplierByNode[id] ?? 1;
      const affected =
        capacity < 1 ||
        (effects.serviceMultiplierByNode[id] ?? 1) > 1 ||
        (effects.errorRateByNode[id] ?? 0) > 0 ||
        effects.targetNodeId === id;
      card.setChaos(
        affected
          ? { eventLabel, severity: capacity <= 0 ? 'down' : 'degraded', target: effects.targetNodeId === id }
          : null,
      );
    }
  };

  const applyPressures = (): void => {
    const sim = graph.simulation ?? DEFAULT_SIMULATION;
    const gameState = getGameState();
    const chaos =
      gameState.activeChaosEvent != null
        ? {
            eventId: gameState.activeChaosEvent,
            targetNodeId: gameState.chaosTargetNodeId ?? undefined,
          }
        : null;
    applyChaosHighlight(chaos);
    if (!sim.running && !chaos) {
      lastPressures = null;
      lastLatencyMs = null;
      lastEdgeRps = null;
      lastPressureReasons = null;
      for (const card of cards.values()) {
        card.setPressure(null);
      }
      const state = getGameState();
      (state as GameStateWithPressure).pressures = null;
      (state as GameStateWithPressure).latencyMs = null;
      (state as GameStateWithPressure).pressureReasons = null;
      return;
    }
    const result = evaluateSimulation(graph, chaos);
    lastPressures = result.nodes;
    lastLatencyMs = result.latencyMs;
    lastEdgeRps = result.edgeRps;
    lastPressureReasons = result.reasons;
    const errorRate = chaos && graph.nodes.length > 0 ? resolveChaosEffects(normalizeGraph(graph), chaos).errorRateByNode : {};
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    for (const [id, card] of cards) {
      const level = result.nodes[id] ?? 'ok';
      const rt = result.runtime[id];
      const node = byId.get(id);
      const source = node ? isTrafficSource(node.type) : false;
      const offered = rt ? rt.servedRps + rt.droppedRps : 0;
      const refused = rt && offered > 0 ? rt.droppedRps / offered : 0;
      const failing = errorRate[id] ?? 0;
      card.setPressure(
        level,
        result.latencyMs[id] ?? null,
        result.reasons[id] ?? null,
        rt
          ? {
              inRps: offered,
              outRps: rt.servedRps,
              success: Math.max(0, (1 - refused) * (1 - failing)),
              utilization: rt.utilization,
              source,
              refused,
              failing,
            }
          : null,
      );
    }
    const state = getGameState();
    (state as GameStateWithPressure).pressures = lastPressures;
    (state as GameStateWithPressure).latencyMs = lastLatencyMs;
    (state as GameStateWithPressure).pressureReasons = lastPressureReasons;
    (state as GameStateWithPressure).hotReadPath = result.hotReadPath;
  };

  const renderEdges = (): void => {
    const endpoints: Record<string, EdgeEndpoints> = {};
    const pairStatus: Record<string, ConnectionPairStatus> = {};
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    for (const edge of graph.edges) {
      const fromCard = cards.get(edge.from)?.root;
      const toCard = cards.get(edge.to)?.root;
      if (!fromCard || !toCard) {
        continue;
      }
      endpoints[edge.id] = edgeAnchors(cardBox(fromCard), cardBox(toCard));
      const fromNode = byId.get(edge.from);
      const toNode = byId.get(edge.to);
      if (fromNode && toNode) {
        pairStatus[edge.id] = assessConnectionPair(fromNode.type, toNode.type).status;
      }
    }
    const sim = graph.simulation ?? DEFAULT_SIMULATION;
    edgeLayer.setSelected(selectedEdgeId);
    const obstacles = [...cards.values()].map((c) => cardBox(c.root));
    edgeLayer.sync(graph.edges, endpoints, sim.running, sim.speed, pairStatus, lastEdgeRps, obstacles);
  };

  farChange.current = () => renderEdges();

  const remountCards = (): void => {
    for (const card of cards.values()) {
      card.destroy();
    }
    cards.clear();
    for (const node of graph.nodes) {
      addCard(node);
    }
    applyPressures();
    renderEdges();
  };

  let configHandler: ((id: string) => void) | null = null;
  const openNodeDetails = (id: string): void => {
    if (configHandler) {
      selectNode(id);
      configHandler(id);
      return;
    }
    selectedNodeId = id;
    selectedEdgeId = null;
    intentPopover.close();
    for (const [cid, c] of cards) {
      c.setSelected(cid === id);
    }
    const n = graph.nodes.find((x) => x.id === id);
    const card = cards.get(id);
    if (n && card) {
      popover.open(n, card.root.getBoundingClientRect());
    }
    renderEdges();
    publishInteraction();
  };

  let deleteNotice: HTMLElement | null = null;
  const selectNode = (id: string | null): void => {
    selectedNodeId = id && graph.nodes.some((n) => n.id === id) ? id : null;
    selectedEdgeId = null;
    intentPopover.close();
    popover.close();
    for (const [cid, c] of cards) c.setSelected(cid === selectedNodeId);
    renderEdges();
    publishInteraction();
  };

  const deleteNodeById = (id: string): void => {
    const removed = graph.nodes.find((n) => n.id === id);
    if (!removed) return;
    graph = {
      ...graph,
      nodes: graph.nodes.filter((n) => n.id !== id),
      edges: graph.edges.filter((e) => e.from !== id && e.to !== id),
    };
    cards.get(id)?.destroy();
    cards.delete(id);
    if (selectedNodeId === id) {
      selectedNodeId = null;
      popover.close();
    }
    if (linkingFrom === id) {
      setLinking(null);
    }
    persist({ recordHistory: true });
    const versionAtDelete = historyVersion;
    deleteNotice?.remove();
    const undo = document.createElement('button');
    undo.type = 'button';
    undo.className = 'sdq-btn sdq-node-deleted__undo';
    undo.setAttribute('data-testid', 'node-deleted-undo');
    undo.textContent = t('undo.label');
    deleteNotice = showAppNotice(document.body, tReplace('node.deleted', { name: removed.label }), {
      testId: 'node-deleted-notice',
      closeLabel: t('config.close'),
      timeoutMs: 8000,
      body: undo,
    });
    const notice = deleteNotice;
    undo.addEventListener('click', () => {
      if (historyVersion === versionAtDelete) performUndo();
      notice.remove();
    });
  };

  const addCard = (node: ComponentNode): void => {
    const card = createNodeCard(node, {
      onSelect: (id) => {
        if (linkingFrom && linkingFrom !== id) {
          completeLinkTo(id);
          return;
        }
        selectedNodeId = id;
        selectedEdgeId = null;
        intentPopover.close();
        popover.close();
        for (const [cid, c] of cards) {
          c.setSelected(cid === id);
        }
        renderEdges();
        publishInteraction();
      },
      onOpenDetails: (id) => {
        openNodeDetails(id);
      },
      onReplicasChange: (id, replicas) => {
        if (locked) return;
        updateNode(id, (n) => ({ ...n, replicas }));
      },
      onDragStart: (id, ev) => {
        if (linkingFrom || locked || pinch) {
          return;
        }
        dragNodeId = id;
        const n = graph.nodes.find((x) => x.id === id);
        if (!n) {
          return;
        }
        const rect = root.getBoundingClientRect();
        const worldX = (ev.clientX - rect.left - panX) / scale;
        const worldY = (ev.clientY - rect.top - panY) / scale;
        dragOffset = { x: worldX - n.position.x, y: worldY - n.position.y };
        try {
          card.root.setPointerCapture(ev.pointerId);
        } catch {
          // Some test environments lack pointer capture
        }
      },
      onOutHandleDown: (id, ev) => {
        ev.stopPropagation();
        if (locked) return;
        setLinking(id);
        linkGesture = {
          pointerId: ev.pointerId,
          x: ev.clientX,
          y: ev.clientY,
          moved: false,
        };
        updateLinkPreview(ev.clientX, ev.clientY);
      },
    });
    world.append(card.root);
    cards.set(node.id, card);
  };

  const canConnect = (from: string, to: string): boolean => {
    if (from === to) {
      return false;
    }
    if (graph.edges.some((e) => e.from === from && e.to === to)) {
      return false;
    }
    const fromNode = graph.nodes.find((n) => n.id === from);
    const toNode = graph.nodes.find((n) => n.id === to);
    if (!fromNode || !toNode) {
      return false;
    }
    return assessConnectionPair(fromNode.type, toNode.type).status !== 'invalid';
  };

  const clientToWorld = (clientX: number, clientY: number): { x: number; y: number } => {
    const rect = root.getBoundingClientRect();
    return {
      x: (clientX - rect.left - panX) / scale,
      y: (clientY - rect.top - panY) / scale,
    };
  };

  const updateLinkPreview = (clientX: number, clientY: number): void => {
    if (!linkingFrom) {
      edgeLayer.setPreview(null);
      return;
    }
    const fromCard = cards.get(linkingFrom)?.root;
    if (!fromCard) {
      edgeLayer.setPreview(null);
      return;
    }
    const from = cardAnchor(fromCard).out;
    const el =
      typeof document.elementFromPoint === 'function'
        ? (document.elementFromPoint(clientX, clientY) as HTMLElement | null)
        : null;
    const targetNode = el?.closest('.sdq-node') as HTMLElement | null;
    const toId = targetNode?.dataset.nodeId;
    if (toId && toId !== linkingFrom) {
      const toCard = cards.get(toId)?.root;
      const fromNode = graph.nodes.find((n) => n.id === linkingFrom);
      const toNode = graph.nodes.find((n) => n.id === toId);
      if (toCard && fromNode && toNode) {
        let status = assessConnectionPair(fromNode.type, toNode.type).status;
        if (graph.edges.some((e) => e.from === linkingFrom && e.to === toId)) {
          status = 'invalid';
        }
        edgeLayer.setPreview(from, cardAnchor(toCard).in, status);
        return;
      }
    }
    edgeLayer.setPreview(from, clientToWorld(clientX, clientY), 'ok');
  };

  const completeLinkTo = (toId: string): boolean => {
    if (!linkingFrom || !canConnect(linkingFrom, toId)) {
      return false;
    }
    const toNode = graph.nodes.find((n) => n.id === toId);
    const edge: ConnectionEdge = {
      id: nextId('edge'),
      from: linkingFrom,
      to: toId,
      direction: 'forward',
      label: toNode ? defaultLabelForDestination(toNode.type) : 'REQ',
    };
    graph = { ...graph, edges: [...graph.edges, edge] };
    persist({ recordHistory: true });
    setLinking(null);
    return true;
  };

  const onPointerMove = (ev: PointerEvent): void => {
    if (touches.has(ev.pointerId)) {
      touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (pinch && touches.size >= 2) {
        const [a, b] = [...touches.values()];
        const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        const rect = root.getBoundingClientRect();
        const midX = (a!.x + b!.x) / 2 - rect.left;
        const midY = (a!.y + b!.y) / 2 - rect.top;
        scale = clampZoom(pinch.scale * (dist / Math.max(1, pinch.dist)));
        panX = midX - pinch.worldX * scale;
        panY = midY - pinch.worldY * scale;
        applyTransform();
        return;
      }
    }
    if (linkGesture && ev.pointerId === linkGesture.pointerId) {
      const dx = ev.clientX - linkGesture.x;
      const dy = ev.clientY - linkGesture.y;
      if (dx * dx + dy * dy > 100) {
        linkGesture.moved = true;
      }
    }
    if (linkingFrom) {
      updateLinkPreview(ev.clientX, ev.clientY);
    }
    if (dragNodeId) {
      wasDragging = true;
      const rect = root.getBoundingClientRect();
      const worldX = (ev.clientX - rect.left - panX) / scale - dragOffset.x;
      const worldY = (ev.clientY - rect.top - panY) / scale - dragOffset.y;
      updateNode(
        dragNodeId,
        (n) => ({
          ...n,
          position: { x: worldX, y: worldY },
        }),
        { recordHistory: false },
      );
      return;
    }
    if (panning) {
      panX = panStart.panX + (ev.clientX - panStart.x);
      panY = panStart.panY + (ev.clientY - panStart.y);
      applyTransform();
    }
  };

  const tryCompleteLink = (clientX: number, clientY: number): boolean => {
    if (!linkingFrom) {
      return false;
    }
    const el =
      typeof document.elementFromPoint === 'function'
        ? (document.elementFromPoint(clientX, clientY) as HTMLElement | null)
        : null;
    const targetNode = el?.closest('.sdq-node') as HTMLElement | null;
    const toId = targetNode?.dataset.nodeId;
    if (toId) {
      return completeLinkTo(toId);
    }
    return false;
  };

  const onPointerUp = (ev: PointerEvent): void => {
    if (touches.delete(ev.pointerId) && touches.size < 2 && pinch) {
      pinch = null;
      panning = false;
      root.classList.remove('sdq-blueprint--panning');
      return;
    }
    root.classList.remove('sdq-blueprint--panning');
    if (linkingFrom && linkGesture && ev.pointerId === linkGesture.pointerId) {
      if (linkGesture.moved) {
        tryCompleteLink(ev.clientX, ev.clientY);
        // Keep linking armed on failed drop so the player can retry or Esc.
        linkGesture = null;
        if (linkingFrom) {
          updateLinkPreview(ev.clientX, ev.clientY);
        }
      } else {
        // Tap on out-handle: keep armed for a second tap on the target node.
        linkGesture = null;
        updateLinkPreview(ev.clientX, ev.clientY);
      }
      if (wasDragging) {
        history.push(graph);
        syncHistoryButtons();
        wasDragging = false;
      }
      dragNodeId = null;
      panning = false;
      return;
    }

    if (linkingFrom) {
      // Second-tap completion is handled in onSelect via completeLinkTo.
      tryCompleteLink(ev.clientX, ev.clientY);
    }
    if (wasDragging) {
      history.push(graph);
      syncHistoryButtons();
      wasDragging = false;
    }
    dragNodeId = null;
    panning = false;
  };

  const onPaletteDrop = (ev: Event): void => {
    const detail = (ev as CustomEvent<PaletteDropDetail>).detail;
    if (!detail || locked) {
      return;
    }
    const rect = root.getBoundingClientRect();
    let x = (detail.clientX - rect.left - panX) / scale - NODE_BOX.w / 2;
    let y = (detail.clientY - rect.top - panY) / scale - NODE_BOX.h / 2;
    if (detail.source === 'tap') {
      const occupied = [...cards.values()].map((c) => cardBox(c.root));
      const free = findFreePosition(occupied, { x: Math.max(0, x), y: Math.max(0, y) });
      x = free.x;
      y = free.y;
    }
    const node = buildNewNode(detail.type, { x, y }, nextId('node'));
    graph = { ...graph, nodes: [...graph.nodes, node] };
    addCard(node);
    persist({ recordHistory: true });
  };

  const startPan = (ev: PointerEvent): void => {
    panning = true;
    panStart = { x: ev.clientX, y: ev.clientY, panX, panY };
    root.classList.add('sdq-blueprint--panning');
  };
  root.addEventListener(
    'pointerdown',
    (ev) => {
      if (ev.pointerType === 'touch') {
        touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (touches.size === 2) {
          ev.preventDefault();
          ev.stopPropagation();
          dragNodeId = null;
          wasDragging = false;
          panning = false;
          if (linkGesture) setLinking(null);
          const [a, b] = [...touches.values()];
          const rect = root.getBoundingClientRect();
          const midX = (a!.x + b!.x) / 2 - rect.left;
          const midY = (a!.y + b!.y) / 2 - rect.top;
          pinch = {
            dist: Math.hypot(a!.x - b!.x, a!.y - b!.y),
            worldX: (midX - panX) / scale,
            worldY: (midY - panY) / scale,
            scale,
          };
        }
        return;
      }
      if (ev.button === 1 || (spaceHeld && ev.button === 0)) {
        ev.preventDefault();
        ev.stopPropagation();
        startPan(ev);
      }
    },
    { capture: true },
  );
  root.addEventListener('pointerdown', (ev) => {
    if ((ev.target as HTMLElement).closest('.sdq-node') || (ev.target as HTMLElement).closest('.sdq-blueprint-zoom')) {
      return;
    }
    if ((ev.target as HTMLElement).closest('[data-edge-id]')) {
      return;
    }
    if (ev.button === 0 || ev.button === 1 || ev.pointerType === 'touch') {
      ev.preventDefault();
      startPan(ev);
      popover.close();
      intentPopover.close();
      selectedNodeId = null;
      selectedEdgeId = null;
      // Do not clear linking on background pan — Esc cancels (mobile miss-tap safe).
      for (const c of cards.values()) {
        c.setSelected(false);
      }
      renderEdges();
      publishInteraction();
    }
  });

  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  root.addEventListener(PALETTE_DROP_EVENT, onPaletteDrop as EventListener);

  let shortcutsEnabled = true;
  const NON_TEXT_INPUTS = new Set(['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color']);

  const setSpaceHeld = (held: boolean): void => {
    spaceHeld = held;
    root.classList.toggle('sdq-blueprint--grab', held);
  };
  const onKeyUp = (ev: KeyboardEvent): void => {
    if (ev.code === 'Space' || ev.key === ' ') setSpaceHeld(false);
  };
  const onBlur = (): void => setSpaceHeld(false);
  const onKeyDown = (ev: KeyboardEvent): void => {
    if (!shortcutsEnabled) {
      return;
    }
    const target = ev.target as HTMLElement;
    const typing =
      (target instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(target.type)) ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable;

    if ((ev.code === 'Space' || ev.key === ' ') && !typing && root.isConnected && !root.closest('[inert]')) {
      const onControl = target instanceof HTMLButtonElement || target.getAttribute?.('role') === 'button';
      if (!onControl) {
        ev.preventDefault();
        if (!ev.repeat) setSpaceHeld(true);
        return;
      }
    }

    if (!typing && (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && !ev.shiftKey) {
      ev.preventDefault();
      performUndo();
      return;
    }
    if (
      !typing &&
      (ev.ctrlKey || ev.metaKey) &&
      (ev.key.toLowerCase() === 'y' || (ev.key.toLowerCase() === 'z' && ev.shiftKey))
    ) {
      ev.preventDefault();
      performRedo();
      return;
    }

    if (ev.key === 'Escape') {
      intentPopover.close();
      popover.close();
      setLinking(null);
      selectedEdgeId = null;
      selectedNodeId = null;
      for (const c of cards.values()) {
        c.setSelected(false);
      }
      renderEdges();
      publishInteraction();
      return;
    }
    if (
      ev.key === 'Enter' &&
      !ev.shiftKey &&
      !ev.ctrlKey &&
      !ev.metaKey &&
      selectedNodeId &&
      !typing &&
      !(target instanceof HTMLButtonElement) &&
      !target.closest?.('a, [role="button"], [role="tab"], [role="menu"], [role="dialog"]')
    ) {
      ev.preventDefault();
      openNodeDetails(selectedNodeId);
      return;
    }
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && (selectedNodeId || selectedEdgeId)) {
      if (typing || target.tagName === 'INPUT' || locked) {
        return;
      }
      if (selectedEdgeId) {
        const removedId = selectedEdgeId;
        clearDbIntentRole(removedId);
        graph = {
          ...graph,
          edges: graph.edges.filter((e) => e.id !== removedId),
        };
        selectedEdgeId = null;
        intentPopover.close();
        persist({ recordHistory: true });
        return;
      }
      if (selectedNodeId) {
        ev.preventDefault();
        deleteNodeById(selectedNodeId);
      }
    }
  };

  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  persist();
  history.push(graph);
  syncHistoryButtons();

  const api: BlueprintCanvas = {
    root,
    getGraph: () => graph,
    setGraph(next) {
      graph = normalizeGraph(next);
      remountCards();
      persist({ recordHistory: true });
      if (graph.nodes.length > 0) {
        fitToView();
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => {
            fitToView();
            renderEdges();
          });
        }
      }
    },
    updateSimulation(partial) {
      graph = {
        ...graph,
        simulation: applySimulationChange(graph.simulation ?? DEFAULT_SIMULATION, partial),
      };
      persist({ recordHistory: false });
    },
    resetHistory() {
      history.clear();
      history.push(graph);
      syncHistoryButtons();
    },
    setShortcutsEnabled(enabled) {
      shortcutsEnabled = enabled;
    },
    refreshPressures() {
      applyPressures();
      renderEdges();
    },
    undo: () => performUndo(),
    redo: () => performRedo(),
    onSelectionChange(listener) {
      selectionListeners.add(listener);
      return () => selectionListeners.delete(listener);
    },
    getSelectedNodeId: () => selectedNodeId,
    setNodeReplicas(id, replicas) {
      updateNode(id, (n) => ({ ...n, replicas: Math.max(1, Math.min(64, Math.round(replicas))) }));
    },
    deleteNode: (id) => {
      if (!locked) deleteNodeById(id);
    },
    openNodeConfig: (id) => openNodeDetails(id),
    setNodeConfig(id, config) {
      if (!locked) updateNode(id, (n) => ({ ...n, config }));
    },
    setNodeNotes(id, notes) {
      updateNode(id, (n) => ({ ...n, implementationNotes: notes }));
    },
    setConfigHandler(handler) {
      configHandler = handler;
      if (handler) popover.close();
    },
    selectNode(id, opts) {
      selectNode(id);
      const card = id ? cards.get(id) : undefined;
      if (opts?.center && card) {
        const box = cardBox(card.root);
        const rect = root.getBoundingClientRect();
        panX = rect.width / 2 - (box.x + box.w / 2) * scale;
        panY = rect.height / 2 - (box.y + box.h / 2) * scale;
        applyTransform();
      }
    },
    zoomBy,
    zoomAt,
    getZoom: () => scale,
    getView: () => {
      const rect = root.getBoundingClientRect();
      return { scale, panX, panY, width: rect.width, height: rect.height };
    },
    centerOn(x, y) {
      const rect = root.getBoundingClientRect();
      panX = rect.width / 2 - x * scale;
      panY = rect.height / 2 - y * scale;
      applyTransform();
    },
    setLocked(next) {
      locked = next;
      root.classList.toggle('sdq-blueprint--locked', next);
      root.dataset.locked = String(next);
      if (next) {
        setLinking(null);
        dragNodeId = null;
      }
      applyTransform();
    },
    isLocked: () => locked,
    fitToView,
    onViewChange(listener) {
      viewListeners.add(listener);
      return () => viewListeners.delete(listener);
    },
    destroy() {
      viewListeners.clear();
      selectionListeners.clear();
      window.removeEventListener(LOCALE_CHANGE_EVENT, labelZoomBar);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      root.removeEventListener('wheel', onWheel);
      root.removeEventListener(PALETTE_DROP_EVENT, onPaletteDrop as EventListener);
      popover.destroy();
      intentPopover.destroy();
      edgeLayer.destroy();
      for (const card of cards.values()) {
        card.destroy();
      }
      zoomBar.remove();
      historyBar.remove();
      linkHint.remove();
      world.remove();
    },
  };
  activeCanvas = api;
  return api;
}

interface GameStateWithPressure {
  pressures?: Record<string, PressureLevel> | null;
  latencyMs?: Record<string, number> | null;
  pressureReasons?: Record<string, string> | null;
  hotReadPath?: boolean;
}

/** Programmatic helpers for tests */
export function placeComponentForTest(
  canvas: BlueprintCanvas,
  type: ComponentType,
  position: { x: number; y: number },
): string {
  const node = buildNewNode(type, position, nextId('node'));
  const graph = canvas.getGraph();
  canvas.setGraph({ ...graph, nodes: [...graph.nodes, node] });
  return node.id;
}

export function connectForTest(
  canvas: BlueprintCanvas,
  from: string,
  to: string,
  label?: string,
): void {
  const graph = canvas.getGraph();
  const toNode = graph.nodes.find((n) => n.id === to);
  const resolved =
    label ?? (toNode ? defaultLabelForDestination(toNode.type) : 'REQ');
  canvas.setGraph({
    ...graph,
    edges: [
      ...graph.edges,
      { id: nextId('edge'), from, to, direction: 'forward', label: resolved },
    ],
  });
}

export function setReplicasForTest(canvas: BlueprintCanvas, id: string, replicas: number): void {
  const graph = canvas.getGraph();
  canvas.setGraph({
    ...graph,
    nodes: graph.nodes.map((n) => (n.id === id ? { ...n, replicas } : n)),
  });
}

export function setNodeConfigForTest(
  canvas: BlueprintCanvas,
  id: string,
  config: ComponentConfig,
  notes?: string,
): void {
  const graph = canvas.getGraph();
  canvas.setGraph({
    ...graph,
    nodes: graph.nodes.map((n) =>
      n.id === id
        ? { ...n, config, ...(notes !== undefined ? { implementationNotes: notes } : {}) }
        : n,
    ),
  });
}
