import { compareDesigns, resolveCompareWorkload, type ArchitectureGraph, type Locale, type Problem } from '@sdq/shared';
import { getLocale } from '../i18n/locale';
import { t } from '../i18n/t';
import { uiIcon } from '../theme/runes';
import { MQ } from './breakpoints';
import { deleteVersion, formatClock, loadVersions, renameVersion, sealVersion, type DesignVersion } from '../storage/versions';
import { mountCompareView, type CompareView } from './compare-view';
import { renderMiniMap } from './mini-map';

export interface VersionsDrawerOptions {
  scope: string;
  problem?: Problem;
  getGraph: () => ArchitectureGraph;
  getLocale: () => Locale;
  /** Puts a sealed graph back on the canvas as one undoable step. */
  onRestore: (graph: ArchitectureGraph, name: string) => void;
  onCompared?: () => void;
  onChange?: (count: number) => void;
  storage?: Storage;
  now?: () => Date;
  promptName?: (current: string) => string | null;
}

export interface VersionsDrawer {
  root: HTMLElement;
  open(): void;
  close(): void;
  isOpen(): boolean;
  toggle(): void;
  count(): number;
  seal(opts?: { name?: string; judge?: DesignVersion['judge'] }): DesignVersion | null;
  compareView(): CompareView | null;
  refresh(): void;
  destroy(): void;
}

function injectStyles(): void {
  if (document.getElementById('sdq-versions-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-versions-styles';
  style.textContent = `
    .sdq-versions { position: fixed; top: var(--cv-top, 56px); right: 0; bottom: 0; width: 380px; z-index: 35; display: flex; flex-direction: column; background: var(--g-crypt); border-left: 1px solid var(--g-line-rune); box-shadow: var(--g-float); font-family: var(--g-font-body); color: var(--g-bone); }
    .sdq-versions[hidden] { display: none; }
    .sdq-versions__head { display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 16px; border-bottom: 1px solid var(--g-line-iron); }
    .sdq-versions__head h2 { flex: 1; margin: 0; font: 700 22px var(--g-font-display); }
    .sdq-versions__body { flex: 1; min-height: 0; overflow: auto; padding: 12px 16px; display: grid; align-content: start; gap: 12px; }
    .sdq-versions__note { margin: 0; font-size: 14px; line-height: 1.45; color: var(--g-ash); }
    .sdq-versions__status { margin: 0; font-size: 14px; color: var(--g-ok); min-height: 1.4em; }
    .sdq-versions__status[data-error="true"] { color: var(--g-hot); }
    .sdq-versions__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    .sdq-versions__item { display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; gap: 4px 8px; align-items: center; padding: 8px; background: var(--g-stone); border: 1px solid transparent; border-radius: var(--g-r-panel); }
    .sdq-versions__item[data-picked="true"] { border-color: var(--g-arcane); }
    .sdq-versions__pick { width: 44px; height: 44px; display: grid; place-items: center; cursor: pointer; }
    .sdq-versions__pick input { width: 20px; height: 20px; accent-color: var(--g-arcane); cursor: pointer; }
    .sdq-versions__name { margin: 0; font: 700 15px var(--g-font-body); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sdq-versions__meta { margin: 0; font: 500 12px var(--g-font-mono); color: var(--g-dust); }
    .sdq-versions__seal { font: 600 13px var(--g-font-mono); color: var(--g-ok); }
    .sdq-versions__seal[data-verdict="PARTIAL"] { color: var(--g-warn); }
    .sdq-versions__seal[data-verdict="FAIL"] { color: var(--g-hot); }
    .sdq-versions__tools { display: flex; gap: 2px; }
    .sdq-versions__tool { width: 44px; height: 44px; display: grid; place-items: center; background: none; border: 1px solid transparent; border-radius: var(--g-r-ctl); color: var(--g-ash); cursor: pointer; font: 700 13px var(--g-font-body); }
    .sdq-versions__tool:hover { color: var(--g-bone); background: var(--g-stone-hi); border-color: var(--g-line-iron); }
    .sdq-versions__tool svg { width: 18px; height: 18px; }
    .sdq-versions__thumb { grid-column: 2 / -1; }
    .sdq-versions__thumb svg { width: 132px; height: 84px; }
    .sdq-versions__foot { display: flex; gap: 8px; padding: 12px 16px calc(12px + env(safe-area-inset-bottom, 0px)); border-top: 1px solid var(--g-line-iron); }
    .sdq-versions__foot .sdq-btn { flex: 1; }
    @media ${MQ.portrait} {
      .sdq-versions { top: auto; left: 0; width: 100%; height: 80dvh; border-left: 0; border-top: 1px solid var(--g-line-rune); border-radius: 8px 8px 0 0; }
    }
  `;
  document.head.append(style);
}

/** Older auto-seals carried the time in the name ("Submetida · 14:32"); the time already shows in the meta line. */
export function versionTitle(v: Pick<DesignVersion, 'name' | 'createdAt'>): string {
  const suffix = ` · ${formatClock(v.createdAt)}`;
  return v.name.endsWith(suffix) ? v.name.slice(0, -suffix.length) : v.name;
}

/** "hoje, 14:32" or "03/12, 14:32" (CANVAS-V2 §5). */
export function versionWhen(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  const day = sameDay
    ? t('versions.today')
    : new Intl.DateTimeFormat(getLocale() === 'en' ? 'en-US' : 'pt-BR', { day: '2-digit', month: '2-digit' }).format(d);
  return `${day}, ${formatClock(iso)}`;
}

export function mountVersionsDrawer(host: HTMLElement, opts: VersionsDrawerOptions): VersionsDrawer {
  injectStyles();
  const root = document.createElement('aside');
  root.className = 'sdq-versions';
  root.setAttribute('data-testid', 'versions-drawer');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-labelledby', 'sdq-versions-title');
  root.hidden = true;

  const head = document.createElement('div');
  head.className = 'sdq-versions__head';
  const h2 = document.createElement('h2');
  h2.id = 'sdq-versions-title';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'sdq-versions__tool';
  closeBtn.setAttribute('data-testid', 'versions-close');
  closeBtn.append(uiIcon('close'));
  head.append(h2, closeBtn);

  const body = document.createElement('div');
  body.className = 'sdq-versions__body';
  const sealBtn = document.createElement('button');
  sealBtn.type = 'button';
  sealBtn.className = 'sdq-btn';
  sealBtn.setAttribute('data-testid', 'versions-seal');
  const status = document.createElement('p');
  status.className = 'sdq-versions__status';
  status.setAttribute('role', 'status');
  status.setAttribute('data-testid', 'versions-status');
  const note = document.createElement('p');
  note.className = 'sdq-versions__note';
  const list = document.createElement('ul');
  list.className = 'sdq-versions__list';
  list.setAttribute('data-testid', 'versions-list');
  body.append(sealBtn, status, note, list);

  const foot = document.createElement('div');
  foot.className = 'sdq-versions__foot';
  const compareBtn = document.createElement('button');
  compareBtn.type = 'button';
  compareBtn.className = 'sdq-btn';
  compareBtn.setAttribute('data-testid', 'versions-compare');
  foot.append(compareBtn);

  root.append(head, body, foot);
  host.append(root);

  let versions = loadVersions(opts.scope, opts.storage);
  let picked: string[] = [];
  let compare: CompareView | null = null;

  const setStatus = (text: string, error = false): void => {
    status.textContent = text;
    status.dataset.error = String(error);
  };

  const renderList = (): void => {
    picked = picked.filter((id) => versions.some((v) => v.id === id));
    h2.textContent = t('versions.title');
    closeBtn.setAttribute('aria-label', t('versions.close'));
    sealBtn.textContent = t('versions.seal');
    note.textContent = versions.length === 0 ? t('versions.empty') : `${t('versions.hint')} ${t('versions.limit')}`;
    compareBtn.textContent = picked.length === 1 ? t('versions.compareCurrent') : t('versions.compare');
    compareBtn.disabled = picked.length === 0;
    list.replaceChildren();
    for (const v of [...versions].reverse()) {
      const li = document.createElement('li');
      li.className = 'sdq-versions__item';
      li.dataset.picked = String(picked.includes(v.id));
      li.setAttribute('data-testid', `version-${v.id}`);
      const pick = document.createElement('label');
      pick.className = 'sdq-versions__pick';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = picked.includes(v.id);
      box.setAttribute('aria-label', t('versions.pick').replace('{name}', v.name));
      box.setAttribute('data-testid', `version-pick-${v.id}`);
      box.addEventListener('change', () => {
        if (box.checked) picked = [...picked.filter((id) => id !== v.id), v.id].slice(-2);
        else picked = picked.filter((id) => id !== v.id);
        renderList();
      });
      pick.append(box);
      const text = document.createElement('div');
      text.style.minWidth = '0';
      const name = document.createElement('p');
      name.className = 'sdq-versions__name';
      name.textContent = versionTitle(v);
      name.title = v.name;
      const meta = document.createElement('p');
      meta.className = 'sdq-versions__meta';
      meta.append(document.createTextNode(`${versionWhen(v.createdAt)} · ${v.graph.nodes.length} ▪`));
      if (v.judge) {
        const seal = document.createElement('span');
        seal.className = 'sdq-versions__seal';
        seal.dataset.verdict = v.judge.verdict;
        seal.textContent = ` · ${t(`verdict.${v.judge.verdict}`)} ${v.judge.score}`;
        meta.append(seal);
      }
      text.append(name, meta);
      const tools = document.createElement('div');
      tools.className = 'sdq-versions__tools';
      const rename = document.createElement('button');
      rename.type = 'button';
      rename.className = 'sdq-versions__tool';
      rename.setAttribute('aria-label', `${t('versions.rename')}: ${v.name}`);
      rename.title = t('versions.rename');
      rename.textContent = 'Aa';
      rename.addEventListener('click', () => {
        const ask = opts.promptName ?? ((current: string) => window.prompt(t('versions.renamePrompt'), current));
        const next = ask(v.name);
        if (next) {
          versions = renameVersion(opts.scope, v.id, next, opts.storage);
          renderList();
        }
      });
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'sdq-versions__tool';
      del.setAttribute('aria-label', `${t('versions.delete')}: ${v.name}`);
      del.title = t('versions.delete');
      del.setAttribute('data-testid', `version-delete-${v.id}`);
      del.append(uiIcon('close'));
      del.addEventListener('click', () => {
        versions = deleteVersion(opts.scope, v.id, opts.storage);
        renderList();
        opts.onChange?.(versions.length);
      });
      tools.append(rename, del);
      const thumb = document.createElement('div');
      thumb.className = 'sdq-versions__thumb';
      thumb.append(renderMiniMap(v.graph, { width: 132, height: 84, label: v.name }));
      li.append(pick, text, tools, thumb);
      list.append(li);
    }
  };

  const seal: VersionsDrawer['seal'] = (sealOpts = {}) => {
    const result = sealVersion(opts.scope, opts.getGraph(), { ...sealOpts, storage: opts.storage, now: opts.now });
    if (!result.ok) {
      setStatus(t(result.reason === 'oversize' ? 'versions.oversize' : 'versions.emptyCanvas'), true);
      return null;
    }
    versions = result.versions;
    setStatus(t('versions.sealed').replace('{name}', result.version.name));
    renderList();
    opts.onChange?.(versions.length);
    return result.version;
  };

  const openCompare = (): void => {
    const chosen = picked.map((id) => versions.find((v) => v.id === id)).filter((v): v is DesignVersion => Boolean(v));
    if (chosen.length === 0) return;
    chosen.sort((x, y) => x.createdAt.localeCompare(y.createdAt));
    const a = chosen[0]!;
    const current = { name: t('versions.current'), graph: opts.getGraph() };
    const b = chosen[1] ?? null;
    const sideB = b ? { name: b.name, graph: b.graph } : current;
    const locale = opts.getLocale();
    const comparison = compareDesigns(a.graph, sideB.graph, {
      workload: resolveCompareWorkload(opts.problem, opts.getGraph().simulation),
      problem: opts.problem,
      locale,
      judged: { a: a.judge?.score, b: b?.judge?.score },
    });
    compare = mountCompareView(document.body, {
      comparison,
      a: { name: a.name, graph: a.graph },
      b: sideB,
      locale,
      canRestore: { a: true, b: Boolean(b) },
      onRestore: (side) => {
        const v = side === 'a' ? a : b;
        if (!v) return;
        opts.onRestore(v.graph, v.name);
        setStatus(t('compare.restored').replace('{name}', v.name));
        compare?.close();
      },
      onClose: () => {
        compare = null;
        compareBtn.focus();
      },
    });
    opts.onCompared?.();
  };

  sealBtn.addEventListener('click', () => seal());
  compareBtn.addEventListener('click', openCompare);

  const close = (): void => {
    root.hidden = true;
  };
  const open = (): void => {
    versions = loadVersions(opts.scope, opts.storage);
    setStatus('');
    renderList();
    root.hidden = false;
    sealBtn.focus();
  };
  closeBtn.addEventListener('click', close);
  renderList();

  return {
    root,
    open,
    close,
    isOpen: () => !root.hidden,
    toggle: () => (root.hidden ? open() : close()),
    count: () => versions.length,
    seal,
    compareView: () => compare,
    refresh: () => {
      versions = loadVersions(opts.scope, opts.storage);
      renderList();
    },
    destroy: () => {
      compare?.close();
      root.remove();
    },
  };
}
