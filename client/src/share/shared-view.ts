import { SANDBOX_PROBLEM_ID, formatCompactNumber, getProblem, localizeProblem, percentText } from '@sdq/shared';
import type { BlueprintCanvas } from '../blueprint/blueprint-canvas';
import { getLocale } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { getGameState } from '../test-hook';
import { setCanvasInteractive } from '../ui/canvas-interactivity';
import { mountVfx, type Vfx } from '../vfx/mount-vfx';
import type { SharedDesignView } from './short-link';

const STYLE_ID = 'sg-shared-view-styles';

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .sg-shared-view {
      position: fixed; z-index: 40; box-sizing: border-box;
      top: calc(12px + env(safe-area-inset-top, 0px)); left: 12px;
      width: min(380px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow-y: auto;
      display: flex; flex-direction: column; gap: var(--g-s3, 12px);
      padding: var(--g-s4, 16px); border-radius: var(--g-r-panel, 4px);
      background: var(--g-crypt); border: 1px solid var(--g-line-gold); color: var(--g-bone);
      font: 500 15px/1.4 var(--g-font-body);
    }
    .sg-shared-view__badge {
      align-self: flex-start; padding: 2px 8px; border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl, 2px);
      color: var(--g-ash); font: 600 12px/1.4 var(--g-font-mono); text-transform: uppercase; letter-spacing: .04em;
    }
    .sg-shared-view__title { margin: 0; font: 400 28px/1.1 var(--g-font-display); overflow-wrap: anywhere; }
    .sg-shared-view__meta { margin: 0; color: var(--g-ash); overflow-wrap: anywhere; }
    .sg-shared-view__stats { margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--g-s2, 8px) var(--g-s4, 16px); }
    .sg-shared-view__stats div { min-width: 0; }
    .sg-shared-view__stats dt { color: var(--g-dust); font-size: 13px; }
    .sg-shared-view__stats dd { margin: 0; font: 600 18px/1.3 var(--g-font-mono); overflow-wrap: anywhere; }
    .sg-shared-view__actions { display: flex; flex-wrap: wrap; gap: var(--g-s2, 8px); }
    .sg-shared-view__actions .sdq-btn { flex: 1 1 auto; min-height: 44px; }
    @media (max-width: 599px), (max-height: 499px) {
      .sg-shared-view {
        top: auto; left: 8px; right: 8px; width: auto;
        bottom: calc(8px + env(safe-area-inset-bottom, 0px)); max-height: 55dvh;
      }
      .sg-shared-view__title { font-size: 22px; }
      .sg-shared-view__stats { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    }
    @media (max-height: 499px) {
      .sg-shared-view { left: auto; width: min(360px, calc(100vw - 16px)); top: calc(8px + env(safe-area-inset-top, 0px)); max-height: calc(100dvh - 16px); }
      .sg-shared-view__stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
  `;
  document.head.append(style);
}

export interface SharedViewOptions {
  canvas: BlueprintCanvas | null;
  canvasHost: HTMLElement | null;
  view: SharedDesignView;
  storage?: Storage;
  onFork: () => void;
  onExit: () => void;
}

export interface SharedView {
  root: HTMLElement;
  destroy(): void;
}

function missionLabel(problemId: string): string {
  if (problemId === SANDBOX_PROBLEM_ID) return t('shareLink.lab');
  const problem = getProblem(problemId);
  return problem ? localizeProblem(problem, getLocale()).title : problemId;
}

/**
 * Página só-leitura de um desenho publicado (`/play?d=<slug>`): o canvas de sempre, travado (só pan e zoom),
 * com a simulação e os efeitos rodando, e um painel com título, números e "Abrir no meu canvas".
 */
export function mountSharedView(container: HTMLElement, options: SharedViewOptions): SharedView {
  ensureStyles();
  const { canvas, canvasHost, view } = options;
  const { design, stats } = view;
  const lang = getLocale() === 'en' ? 'en' : 'pt-BR';

  let vfx: Vfx | null = null;
  if (canvas) {
    canvas.setGraph(design.graph);
    canvas.resetHistory();
    canvas.setLocked?.(true);
    canvas.updateSimulation({ running: true });
    canvas.setShortcutsEnabled(false);
    try {
      vfx = mountVfx({ canvas, storage: options.storage });
    } catch {
      vfx = null;
    }
  }
  setCanvasInteractive(canvasHost, true);

  const root = document.createElement('section');
  root.className = 'sg-shared-view';
  root.setAttribute('data-testid', 'shared-view');
  root.setAttribute('aria-labelledby', 'sg-shared-view-title');

  const badge = document.createElement('span');
  badge.className = 'sg-shared-view__badge';
  badge.textContent = t('shareLink.badge');

  const title = document.createElement('h1');
  title.id = 'sg-shared-view-title';
  title.className = 'sg-shared-view__title';
  title.setAttribute('data-testid', 'shared-view-title');
  title.textContent = design.title ?? t('shareLink.fallbackTitle');

  const meta = document.createElement('p');
  meta.className = 'sg-shared-view__meta';
  meta.textContent = `${missionLabel(design.problemId)} · ${tReplace('shareLink.pieces', { nodes: stats.nodes, edges: stats.edges })}`;

  const list = document.createElement('dl');
  list.className = 'sg-shared-view__stats';
  list.setAttribute('data-testid', 'shared-view-stats');
  const rows: Array<[string, string]> = [
    [t('shareLink.stat.load'), `${formatCompactNumber(stats.loadRps, lang)} req/s`],
    [t('shareLink.stat.served'), `${formatCompactNumber(stats.servedRps, lang)} req/s`],
    [t('shareLink.stat.latency'), `${stats.p95LatencyMs} ms`],
    [t('shareLink.stat.availability'), percentText(stats.availabilityPct.toLocaleString(lang), lang)],
  ];
  for (const [label, value] of rows) {
    const row = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.textContent = value;
    row.append(dt, dd);
    list.append(row);
  }

  const actions = document.createElement('div');
  actions.className = 'sg-shared-view__actions';
  const fork = document.createElement('button');
  fork.type = 'button';
  fork.className = 'sdq-btn sdq-btn--primary';
  fork.setAttribute('data-testid', 'shared-fork');
  fork.textContent = t('shareLink.fork');
  fork.addEventListener('click', () => options.onFork());
  const exit = document.createElement('button');
  exit.type = 'button';
  exit.className = 'sdq-btn sdq-btn--ghost';
  exit.setAttribute('data-testid', 'shared-exit');
  exit.textContent = t('shareLink.exit');
  exit.addEventListener('click', () => options.onExit());
  actions.append(fork, exit);

  root.append(badge, title, meta, list, actions);
  container.append(root);

  const state = getGameState();
  state.problemId = design.problemId;
  state.sharedView = { slug: view.slug, readOnly: true, nodes: stats.nodes, edges: stats.edges };

  return {
    root,
    destroy() {
      vfx?.destroy();
      if (canvas) {
        canvas.updateSimulation({ running: false });
        canvas.setLocked?.(false);
      }
      root.remove();
      delete getGameState().sharedView;
    },
  };
}
