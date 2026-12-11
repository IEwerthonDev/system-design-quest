import { formatUsd, type Better, type DesignComparison, type DesignMetrics, type Locale } from '@sdq/shared';
import { t } from '../i18n/t';
import { uiIcon } from '../theme/runes';
import { renderMiniMap } from './mini-map';
import type { ArchitectureGraph } from '@sdq/shared';

export interface CompareSide {
  name: string;
  graph: ArchitectureGraph;
}

export interface CompareViewOptions {
  comparison: DesignComparison;
  a: CompareSide;
  b: CompareSide;
  locale: Locale;
  /** Omitted → no Restore buttons (e.g. the current drawing as side B). */
  onRestore?: (side: 'a' | 'b') => void;
  canRestore?: { a: boolean; b: boolean };
  onClose: () => void;
}

export interface CompareView {
  root: HTMLElement;
  close(): void;
}

type RowKey = Exclude<keyof DesignMetrics, 'findings'> | 'findings';

function injectStyles(): void {
  if (document.getElementById('sdq-compare-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-compare-styles';
  style.textContent = `
    .sdq-compare { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; overflow: hidden; padding: 24px 16px; background: color-mix(in srgb, var(--g-abyss) 78%, transparent); font-family: var(--g-font-body); color: var(--g-bone); }
    .sdq-compare__card { position: relative; width: min(860px, 100%); max-height: calc(100dvh - 48px); display: flex; flex-direction: column; background: var(--g-crypt); border: 1px solid var(--g-line-rune); border-radius: var(--g-r-panel); box-shadow: var(--g-float); padding: 24px 24px 0; }
    .sdq-compare__body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
    .sdq-compare__head { display: flex; align-items: flex-start; gap: 12px; margin-bottom: 16px; }
    .sdq-compare__head h2 { flex: 1; margin: 0; font: 700 28px/1.1 var(--g-font-display); }
    .sdq-compare__workload { margin: 4px 0 0; font: 500 15px var(--g-font-body); color: var(--g-ash); }
    .sdq-compare__close { flex: none; width: var(--g-touch); height: var(--g-touch); display: grid; place-items: center; background: none; border: 1px solid transparent; border-radius: var(--g-r-ctl); color: var(--g-ash); cursor: pointer; }
    .sdq-compare__close:hover { color: var(--g-bone); background: var(--g-stone); border-color: var(--g-line-iron); }
    .sdq-compare__close svg { width: 20px; height: 20px; }
    .sdq-compare__maps { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }
    .sdq-compare__map { padding: 12px; background: var(--g-stone); border-radius: var(--g-r-panel); }
    .sdq-compare__map h3 { margin: 0 0 8px; font: 700 16px var(--g-font-body); }
    .sdq-compare__map h3 b { font-family: var(--g-font-mono); color: var(--g-arcane); margin-right: 6px; }
    .sdq-compare__seg { display: none; gap: 4px; margin-bottom: 12px; }
    .sdq-compare table { width: 100%; border-collapse: collapse; font-size: 15px; }
    .sdq-compare th, .sdq-compare td { padding: 10px 8px; border-bottom: 1px solid var(--g-line-iron); text-align: left; vertical-align: baseline; }
    .sdq-compare thead th { font: 600 13px var(--g-font-body); color: var(--g-dust); }
    .sdq-compare tbody th { font-weight: 500; color: var(--g-ash); }
    .sdq-compare td { font: 500 15px var(--g-font-mono); font-variant-numeric: tabular-nums; color: var(--g-bone); }
    .sdq-compare td[data-better="true"] { color: var(--g-ok); }
    .sdq-compare td[data-better="true"]::before { content: "▲ "; font-size: 12px; }
    .sdq-compare td.sdq-compare__text { font-family: var(--g-font-body); }
    .sdq-compare__actions { flex: none; display: flex; flex-wrap: wrap; gap: 8px; margin: 0 -24px; padding: 14px 24px; border-top: 1px solid var(--g-line-iron); background: var(--g-crypt); border-radius: 0 0 var(--g-r-panel) var(--g-r-panel); }
    .sdq-compare__actions .sdq-compare__done { margin-left: auto; }
    @media (max-width: 640px) {
      .sdq-compare { padding: 0; }
      .sdq-compare__card { min-height: 100dvh; max-height: 100dvh; border: 0; border-radius: 0; padding: 16px 12px 0; }
      .sdq-compare__actions { margin: 0 -12px; padding: 12px 12px calc(12px + env(safe-area-inset-bottom, 0px)); border-radius: 0; }
      .sdq-compare__head h2 { font-size: 24px; }
      .sdq-compare__seg { display: flex; }
      .sdq-compare__maps { grid-template-columns: 1fr; }
      .sdq-compare__maps[data-show="a"] .sdq-compare__map[data-side="b"],
      .sdq-compare__maps[data-show="b"] .sdq-compare__map[data-side="a"] { display: none; }
      .sdq-compare th, .sdq-compare td { padding: 10px 4px; font-size: 14px; }
      .sdq-compare__actions .sdq-btn { flex: 1 1 140px; }
    }
  `;
  document.head.append(style);
}

function num(value: number, locale: Locale, digits = 0): string {
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value);
}

function cell(key: RowKey, m: DesignMetrics, locale: Locale): string {
  switch (key) {
    case 'headroomFactor':
      return `${num(m.headroomFactor, locale, 2)}×`;
    case 'maxRps':
      return `${num(m.maxRps, locale)} RPS`;
    case 'bottleneckLabel':
      return m.bottleneckLabel ?? t('compare.none');
    case 'readP50':
      return `${num(m.readP50, locale, 1)} ms`;
    case 'readP99':
      return `${num(m.readP99, locale, 1)} ms`;
    case 'writeP99':
      return `${num(m.writeP99, locale, 1)} ms`;
    case 'availability':
      return `${num(m.availability, locale, 2)}%`;
    case 'monthlyCostUsd':
      return formatUsd(m.monthlyCostUsd, locale);
    case 'structuralScore':
      return m.structuralScore == null ? '—' : String(m.structuralScore);
    case 'judgeScore':
      return m.judgeScore == null ? t('compare.notJudged') : String(m.judgeScore);
    case 'findings':
      return String(m.findings.blocker + m.findings.major + m.findings.minor);
  }
}

const ROWS: Array<{ key: RowKey; label: string }> = [
  { key: 'headroomFactor', label: 'compare.row.headroom' },
  { key: 'maxRps', label: 'compare.row.maxRps' },
  { key: 'bottleneckLabel', label: 'compare.row.bottleneck' },
  { key: 'readP50', label: 'compare.row.readP50' },
  { key: 'readP99', label: 'compare.row.readP99' },
  { key: 'writeP99', label: 'compare.row.writeP99' },
  { key: 'availability', label: 'compare.row.availability' },
  { key: 'monthlyCostUsd', label: 'compare.row.cost' },
  { key: 'structuralScore', label: 'compare.row.structural' },
  { key: 'judgeScore', label: 'compare.row.judge' },
  { key: 'findings', label: 'compare.row.findings' },
];

export function mountCompareView(host: HTMLElement, opts: CompareViewOptions): CompareView {
  injectStyles();
  const { comparison, locale } = opts;
  const root = document.createElement('div');
  root.className = 'sdq-compare';
  root.setAttribute('data-testid', 'compare-view');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  const card = document.createElement('div');
  card.className = 'sdq-compare__card';

  const head = document.createElement('div');
  head.className = 'sdq-compare__head';
  const titleWrap = document.createElement('div');
  titleWrap.style.flex = '1';
  const h2 = document.createElement('h2');
  h2.id = 'sdq-compare-title';
  h2.textContent = t('compare.title');
  root.setAttribute('aria-labelledby', h2.id);
  const workload = document.createElement('p');
  workload.className = 'sdq-compare__workload';
  workload.setAttribute('data-testid', 'compare-workload');
  const total = comparison.workload.readRps + comparison.workload.writeRps;
  workload.textContent = t('compare.workload')
    .replace('{rps}', num(total, locale))
    .replace('{read}', num(total > 0 ? (100 * comparison.workload.readRps) / total : 0, locale));
  titleWrap.append(h2, workload);
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'sdq-compare__close';
  closeBtn.setAttribute('data-testid', 'compare-close');
  closeBtn.setAttribute('aria-label', t('compare.close'));
  closeBtn.append(uiIcon('close'));
  head.append(titleWrap, closeBtn);

  const seg = document.createElement('div');
  seg.className = 'sdq-compare__seg';
  seg.setAttribute('role', 'group');
  const maps = document.createElement('div');
  maps.className = 'sdq-compare__maps';
  maps.dataset.show = 'a';
  for (const side of ['a', 'b'] as const) {
    const s = opts[side];
    const box = document.createElement('section');
    box.className = 'sdq-compare__map';
    box.dataset.side = side;
    const h3 = document.createElement('h3');
    const tag = document.createElement('b');
    tag.textContent = side.toUpperCase();
    h3.append(tag, document.createTextNode(s.name));
    box.append(h3, renderMiniMap(s.graph, { label: s.name }));
    maps.append(box);
    const segBtn = document.createElement('button');
    segBtn.type = 'button';
    segBtn.className = 'sdq-btn';
    segBtn.setAttribute('aria-pressed', String(side === 'a'));
    segBtn.textContent = t('compare.showMap').replace('{side}', side.toUpperCase());
    segBtn.addEventListener('click', () => {
      maps.dataset.show = side;
      for (const b of seg.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === segBtn));
    });
    seg.append(segBtn);
  }

  const table = document.createElement('table');
  table.setAttribute('data-testid', 'compare-table');
  const thead = document.createElement('thead');
  const hr = document.createElement('tr');
  for (const text of [t('compare.metric'), `A · ${opts.a.name}`, `B · ${opts.b.name}`]) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = text;
    hr.append(th);
  }
  thead.append(hr);
  const tbody = document.createElement('tbody');
  for (const row of ROWS) {
    const tr = document.createElement('tr');
    tr.dataset.row = row.key;
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = t(row.label);
    tr.append(th);
    const better: Better = comparison.better[row.key];
    for (const side of ['a', 'b'] as const) {
      const td = document.createElement('td');
      td.setAttribute('data-testid', `compare-${row.key}-${side}`);
      if (row.key === 'bottleneckLabel') td.className = 'sdq-compare__text';
      td.textContent = cell(row.key, comparison[side], locale);
      if (better === side) {
        td.dataset.better = 'true';
        const sr = document.createElement('span');
        sr.className = 'sr-only';
        sr.textContent = ` (${t('compare.better')})`;
        td.append(sr);
      }
      tr.append(td);
    }
    tbody.append(tr);
  }
  table.append(thead, tbody);

  const actions = document.createElement('div');
  actions.className = 'sdq-compare__actions';
  if (opts.onRestore) {
    for (const side of ['a', 'b'] as const) {
      if (opts.canRestore && !opts.canRestore[side]) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sdq-btn';
      btn.setAttribute('data-testid', `compare-restore-${side}`);
      btn.textContent = t('compare.restore').replace('{side}', side.toUpperCase());
      btn.addEventListener('click', () => opts.onRestore?.(side));
      actions.append(btn);
    }
  }

  const done = document.createElement('button');
  done.type = 'button';
  done.className = 'sdq-btn sdq-compare__done';
  done.setAttribute('data-testid', 'compare-done');
  done.textContent = t('compare.done');
  done.addEventListener('click', () => close());
  actions.append(done);
  const body = document.createElement('div');
  body.className = 'sdq-compare__body';
  body.append(seg, maps, table);
  card.append(head, body, actions);
  root.append(card);
  host.append(root);

  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      close();
    }
  };
  const close = (): void => {
    document.removeEventListener('keydown', onKey, true);
    root.remove();
    opts.onClose();
  };
  document.addEventListener('keydown', onKey, true);
  closeBtn.addEventListener('click', close);
  root.addEventListener('click', (ev) => {
    if (ev.target === root) close();
  });
  closeBtn.focus();
  return { root, close };
}
