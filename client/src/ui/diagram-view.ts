import { getComponentMeta, type ArchitectureGraph } from '@sdq/shared';
import { graphToMermaid } from '../export/mermaid';
import { LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { t } from '../i18n/t';
import { PALETTE_CHANGE_EVENT } from '../theme/palette-preference';
import { resolveToken } from '../theme/tokens';
import { chromeIcon, type ChromeGlyph } from '../theme/ui-glyphs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const BOX_W = 176;
const BOX_H = 48;
const GAP_X = 48;
const GAP_Y = 64;

export interface DiagramView {
  root: HTMLElement;
  setOpen(open: boolean): void;
  isOpen(): boolean;
  refresh(): void;
  getCode(): string;
  destroy(): void;
}

/** Layers by longest path from the entry nodes, so the preview reads top to bottom like the flow. */
export function layerNodes(graph: ArchitectureGraph): Map<string, number> {
  const depth = new Map<string, number>(graph.nodes.map((n) => [n.id, 0]));
  for (let pass = 0; pass < graph.nodes.length; pass += 1) {
    let changed = false;
    for (const e of graph.edges) {
      const from = depth.get(e.from);
      const to = depth.get(e.to);
      if (from == null || to == null || e.from === e.to) continue;
      if (to < from + 1 && from + 1 < graph.nodes.length) {
        depth.set(e.to, from + 1);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return depth;
}

export function renderDiagramSvg(graph: ArchitectureGraph): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('xmlns', SVG_NS);
  const depth = layerNodes(graph);
  const layers: string[][] = [];
  const ordered = [...graph.nodes].sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);
  for (const n of ordered) {
    const d = depth.get(n.id) ?? 0;
    (layers[d] ??= []).push(n.id);
  }
  const widest = Math.max(1, ...layers.map((l) => l?.length ?? 0));
  const width = widest * BOX_W + (widest - 1) * GAP_X + 40;
  const height = Math.max(1, layers.length) * (BOX_H + GAP_Y) - GAP_Y + 40;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  const pos = new Map<string, { x: number; y: number }>();
  layers.forEach((layer, d) => {
    const row = layer ?? [];
    const rowW = row.length * BOX_W + (row.length - 1) * GAP_X;
    row.forEach((id, i) => pos.set(id, { x: (width - rowW) / 2 + i * (BOX_W + GAP_X), y: 20 + d * (BOX_H + GAP_Y) }));
  });
  /* cores concretas da paleta ativa: o SVG baixado precisa abrir fora da página */
  const ash = resolveToken('ash');
  const lineRune = resolveToken('line-rune');
  const defs = document.createElementNS(SVG_NS, 'defs');
  defs.innerHTML = `<marker id="sdq-dg-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10Z" fill="${ash}"/></marker>`;
  svg.append(defs);
  for (const e of graph.edges) {
    const a = pos.get(e.from);
    const b = pos.get(e.to);
    if (!a || !b) continue;
    const x1 = a.x + BOX_W / 2;
    const y1 = a.y + BOX_H;
    const x2 = b.x + BOX_W / 2;
    const y2 = b.y - 2;
    const path = document.createElementNS(SVG_NS, 'path');
    const my = (y1 + y2) / 2;
    path.setAttribute('d', `M${x1} ${y1} C${x1} ${my} ${x2} ${my} ${x2} ${y2}`);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', ash);
    path.setAttribute('stroke-width', '1.4');
    path.setAttribute('marker-end', 'url(#sdq-dg-arrow)');
    if (e.direction === 'bidirectional') path.setAttribute('marker-start', 'url(#sdq-dg-arrow)');
    svg.append(path);
    if (e.label) {
      const text = document.createElementNS(SVG_NS, 'text');
      text.setAttribute('x', String((x1 + x2) / 2 + 8));
      text.setAttribute('y', String(my + 4));
      text.setAttribute('fill', ash);
      text.setAttribute('font-family', 'JetBrains Mono, ui-monospace, monospace');
      text.setAttribute('font-size', '12');
      text.textContent = e.label;
      svg.append(text);
    }
  }
  for (const n of graph.nodes) {
    const p = pos.get(n.id)!;
    const rect = document.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('x', String(p.x));
    rect.setAttribute('y', String(p.y));
    rect.setAttribute('width', String(BOX_W));
    rect.setAttribute('height', String(BOX_H));
    rect.setAttribute('rx', '2');
    rect.setAttribute('fill', resolveToken('crypt'));
    rect.setAttribute('stroke', lineRune);
    svg.append(rect);
    const text = document.createElementNS(SVG_NS, 'text');
    text.setAttribute('x', String(p.x + BOX_W / 2));
    text.setAttribute('y', String(p.y + BOX_H / 2 + 5));
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('fill', resolveToken('bone'));
    text.setAttribute('font-family', 'Alegreya Sans, system-ui, sans-serif');
    text.setAttribute('font-size', '15');
    text.setAttribute('font-weight', '700');
    let label = n.label;
    if (!label) {
      try {
        label = getComponentMeta(n.type).label;
      } catch {
        label = n.type;
      }
    }
    text.textContent = `${label}${(n.replicas ?? 1) > 1 ? ` ×${n.replicas}` : ''}`;
    svg.append(text);
  }
  return svg;
}

function injectStyles(): void {
  if (document.getElementById('sdq-diagram-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-diagram-styles';
  style.textContent = `
    .sdq-diagram {
      position: fixed;
      top: var(--cv-top);
      left: var(--cv-left);
      right: var(--cv-right);
      bottom: 0;
      z-index: 11;
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      background: var(--g-abyss);
      color: var(--g-bone);
      font-family: var(--g-font-body);
    }
    .sdq-diagram[hidden] { display: none; }
    .sdq-diagram__col { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
    .sdq-diagram__col + .sdq-diagram__col { border-left: 1px solid var(--g-line-iron); }
    .sdq-diagram__head { display: flex; align-items: center; gap: 8px; min-height: 52px; padding: 0 12px; border-bottom: 1px solid var(--g-line-iron); background: var(--g-crypt); }
    .sdq-diagram__head h2 { margin: 0; font: 700 16px var(--g-font-body); }
    .sdq-diagram__head small { flex: 1; min-width: 0; font: 500 13px var(--g-font-body); color: var(--g-dust); }
    .sdq-diagram__btn { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 12px; background: var(--g-stone); border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); color: var(--g-bone); font: 700 14px var(--g-font-body); cursor: pointer; }
    .sdq-diagram__btn:hover { border-color: var(--g-arcane-hi); background: var(--g-stone-hi); }
    .sdq-diagram__btn svg { width: 16px; height: 16px; }
    .sdq-diagram pre { flex: 1; margin: 0; padding: 16px; overflow: auto; font: 500 14px/1.6 var(--g-font-mono); color: var(--g-ash); white-space: pre; tab-size: 2; }
    .sdq-diagram__preview { flex: 1; min-height: 0; overflow: auto; display: grid; place-items: center; padding: 16px; }
    .sdq-diagram__preview svg { max-width: 100%; height: auto; }
    .sdq-diagram__empty { margin: 24px; font: 500 15px/1.5 var(--g-font-body); color: var(--g-ash); }
    @media (max-width: 1100px) { .sdq-diagram { grid-template-columns: 1fr; grid-template-rows: minmax(0, 1fr) minmax(0, 1fr); } .sdq-diagram__col + .sdq-diagram__col { border-left: 0; border-top: 1px solid var(--g-line-iron); } }
  `;
  document.head.append(style);
}

function download(name: string, mime: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Diagrama mode: the canvas is swapped for read-only Mermaid code and a preview (CANVAS-V2 §1.5). */
export function mountDiagramView(host: HTMLElement, getGraph: () => ArchitectureGraph): DiagramView {
  injectStyles();
  const root = document.createElement('section');
  root.className = 'sdq-diagram';
  root.setAttribute('data-testid', 'diagram-view');
  root.hidden = true;

  const button = (icon: ChromeGlyph, testId: string): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sdq-diagram__btn';
    b.setAttribute('data-testid', testId);
    b.append(chromeIcon(icon), document.createElement('span'));
    return b;
  };
  const codeCol = document.createElement('div');
  codeCol.className = 'sdq-diagram__col';
  const codeHead = document.createElement('div');
  codeHead.className = 'sdq-diagram__head';
  const codeTitle = document.createElement('h2');
  codeTitle.textContent = 'Mermaid';
  const codeNote = document.createElement('small');
  const copyBtn = button('copy', 'diagram-copy');
  const mmdBtn = button('download', 'diagram-download');
  codeHead.append(codeTitle, codeNote, copyBtn, mmdBtn);
  const pre = document.createElement('pre');
  pre.setAttribute('data-testid', 'diagram-code');
  pre.tabIndex = 0;
  codeCol.append(codeHead, pre);

  const previewCol = document.createElement('div');
  previewCol.className = 'sdq-diagram__col';
  const previewHead = document.createElement('div');
  previewHead.className = 'sdq-diagram__head';
  const previewTitle = document.createElement('h2');
  const spacer = document.createElement('small');
  const svgBtn = button('download', 'diagram-download-svg');
  previewHead.append(previewTitle, spacer, svgBtn);
  const preview = document.createElement('div');
  preview.className = 'sdq-diagram__preview';
  preview.setAttribute('data-testid', 'diagram-preview');
  previewCol.append(previewHead, preview);
  root.append(codeCol, previewCol);
  host.append(root);

  let code = '';
  const label = (): void => {
    root.setAttribute('aria-label', t('diagram.title'));
    codeNote.textContent = t('diagram.code');
    copyBtn.lastElementChild!.textContent = t('diagram.copy');
    mmdBtn.lastElementChild!.textContent = t('diagram.download');
    svgBtn.lastElementChild!.textContent = t('diagram.downloadSvg');
    previewTitle.textContent = t('diagram.preview');
  };
  const refresh = (): void => {
    if (root.hidden) return;
    const graph = getGraph();
    code = graphToMermaid(graph);
    pre.textContent = code;
    if (graph.nodes.length === 0) {
      const p = document.createElement('p');
      p.className = 'sdq-diagram__empty';
      p.textContent = t('diagram.empty');
      preview.replaceChildren(p);
    } else {
      preview.replaceChildren(renderDiagramSvg(graph));
    }
    label();
  };
  copyBtn.addEventListener('click', () => {
    void navigator.clipboard?.writeText(code).then(() => {
      copyBtn.lastElementChild!.textContent = t('diagram.copied');
    });
  });
  mmdBtn.addEventListener('click', () => download('desenho.mmd', 'text/plain', code));
  svgBtn.addEventListener('click', () => {
    const svg = preview.querySelector('svg');
    if (svg) download('desenho.svg', 'image/svg+xml', new XMLSerializer().serializeToString(svg));
  });
  label();
  window.addEventListener(LOCALE_CHANGE_EVENT, refresh);
  window.addEventListener(PALETTE_CHANGE_EVENT, refresh);

  return {
    root,
    setOpen(open) {
      root.hidden = !open;
      refresh();
    },
    isOpen: () => !root.hidden,
    refresh,
    getCode: () => code,
    destroy() {
      window.removeEventListener(LOCALE_CHANGE_EVENT, refresh);
      window.removeEventListener(PALETTE_CHANGE_EVENT, refresh);
      root.remove();
    },
  };
}
