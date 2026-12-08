import { localizeProblem, type Problem, type ReqCoverageItem } from '@sdq/shared';
import { getLocale, LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { uiIcon } from '../theme/runes';

export interface ProblemDrawer {
  root: HTMLElement;
  open(): void;
  close(): void;
  toggle(): void;
  isOpen(): boolean;
  /** Re-reads the player's requirements and the last judged coverage. */
  refresh(): void;
  selectTab(id: MissionTab): void;
  selectedTab(): MissionTab;
  destroy(): void;
}

export interface ProblemDrawerOptions {
  /** Requirements the player wrote in the requirements phase. */
  getRequirements?: () => { functional: string[]; nonFunctional: string[] };
  /** Coverage from the last submission, when there is one (judge output). */
  getCoverage?: () => readonly ReqCoverageItem[] | null;
  onClose?: () => void;
  /** Aba Metas (MISSOES-V2 §5): v2 missions open on it. */
  goals?: { root: HTMLElement };
}

/** One requirement and whether the last judged submission covered it (null: not judged yet). */
export interface RequirementRow {
  text: string;
  covered: boolean | null;
}

const norm = (s: string): string => s.trim().toLocaleLowerCase();

/**
 * Pairs the player's requirements with the judge's coverage. Only "covered" counts as covered;
 * nothing is guessed before a submission (CANVAS-V2 §5, "2 de 4 cobertos").
 */
export function requirementRows(
  requirements: { functional: string[]; nonFunctional: string[] },
  coverage: readonly ReqCoverageItem[] | null,
): { rows: RequirementRow[]; covered: number | null } {
  const all = [...requirements.functional, ...requirements.nonFunctional].filter((r) => r.trim());
  if (!coverage || coverage.length === 0) {
    return { rows: all.map((text) => ({ text, covered: null })), covered: null };
  }
  const byText = new Map(coverage.map((c) => [norm(c.requirement), c.status]));
  const rows = all.map((text) => ({ text, covered: byText.has(norm(text)) ? byText.get(norm(text)) === 'covered' : false }));
  return { rows, covered: rows.filter((r) => r.covered).length };
}

function injectStyles(): void {
  if (document.getElementById('sdq-problem-drawer-styles')) {
    return;
  }
  const style = document.createElement('style');
  style.id = 'sdq-problem-drawer-styles';
  style.textContent = `
    .sdq-problem-tab {
      position: fixed;
      left: 0;
      top: 50%;
      transform: translateY(-50%);
      z-index: 22;
      width: var(--sdq-problem-tab-width, 32px);
      box-sizing: border-box;
      writing-mode: vertical-rl;
      text-orientation: mixed;
      background: var(--sdq-bg-elevated);
      color: var(--sdq-text-muted);
      border: 1px solid var(--sdq-border);
      border-left: none;
      border-radius: 0 var(--sdq-radius-sm) var(--sdq-radius-sm) 0;
      padding: 14px 8px;
      font: 700 12px var(--sdq-font);
      letter-spacing: 0.08em;
      cursor: pointer;
      touch-action: manipulation;
    }
    .sdq-problem-tab:hover {
      color: var(--sdq-text);
      border-color: var(--sdq-border-strong);
    }
    .sdq-problem-drawer {
      position: fixed;
      left: 0;
      top: 0;
      width: min(340px, 90vw);
      height: 100%;
      z-index: 21;
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
      background: var(--g-crypt, var(--sdq-bg-elevated));
      border-right: 1px solid var(--g-line-iron, var(--sdq-border));
      color: var(--g-bone, var(--sdq-text));
      font: 15px/1.45 var(--g-font-body, var(--sdq-font));
      transform: translateX(-100%);
      transition: transform 0.2s ease;
    }
    .sdq-problem-drawer--open {
      transform: translateX(0);
    }
    /* the canvas layout restyles the drawer right after mount (phone: bottom sheet); without this the
       closed drawer slides across the screen for a frame on the way between the two closed positions */
    .sdq-problem-drawer.sdq-problem-drawer--boot { transition: none !important; }
    .sdq-problem-drawer__head { display: flex; align-items: center; gap: 8px; padding: 8px 8px 4px 16px; }
    .sdq-problem-drawer__head h2 { flex: 1; margin: 0; font: 700 18px var(--g-font-body, inherit); color: var(--g-bone, inherit); }
    .sdq-problem-drawer__close {
      width: 44px; height: 44px; display: inline-grid; place-items: center; flex: none;
      background: none; border: 1px solid transparent; border-radius: var(--g-r-ctl, 4px); color: var(--g-ash, inherit); cursor: pointer;
    }
    .sdq-problem-drawer__close:hover { color: var(--g-bone); background: var(--g-stone); border-color: var(--g-line-iron); }
    .sdq-problem-drawer__close svg { width: 20px; height: 20px; }
    .sdq-problem-drawer__tabs { display: flex; gap: 2px; margin: 0 16px; border-bottom: 1px solid var(--g-line-iron); }
    .sdq-problem-drawer__tabs[hidden] { display: none; }
    .sdq-problem-drawer__tabs button {
      min-height: 44px; padding: 0 10px; background: none; border: 0; border-bottom: 2px solid transparent;
      color: var(--g-ash); font: 700 14px var(--g-font-body); cursor: pointer;
    }
    .sdq-problem-drawer__tabs button[aria-selected="true"] { color: var(--g-bone); border-bottom-color: var(--g-arcane); }
    .sdq-problem-drawer__body { flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 8px 16px 20px; }
    .sdq-problem-drawer h3 { margin: 0 0 8px; font: 700 16px/1.3 var(--g-font-body, inherit); color: var(--g-bone, inherit); }
    .sdq-problem-drawer h4 { margin: 16px 0 8px; font: 700 14px var(--g-font-body, inherit); color: var(--g-bone, inherit); }
    .sdq-problem-drawer h4 small { margin-left: 6px; font: 500 13px var(--g-font-body, inherit); color: var(--g-dust); }
    .sdq-problem-drawer p { line-height: 1.45; color: var(--g-ash, var(--sdq-text-muted)); margin: 0 0 12px; }
    .sdq-problem-drawer ul { margin: 0; padding-left: 18px; color: var(--g-ash, var(--sdq-text-muted)); }
    .sdq-problem-drawer li { margin-bottom: 6px; }
    .sdq-problem-drawer__reqs { list-style: none; padding: 0 !important; display: grid; gap: 6px; }
    .sdq-problem-drawer__reqs li { display: grid; grid-template-columns: 18px minmax(0, 1fr); gap: 8px; align-items: start; margin: 0; color: var(--g-bone); }
    .sdq-problem-drawer__reqs li[data-covered="false"], .sdq-problem-drawer__reqs li[data-covered="unknown"] { color: var(--g-ash); }
    .sdq-problem-drawer__reqs svg { width: 18px; height: 18px; margin-top: 2px; }
    .sdq-problem-drawer__reqs li[data-covered="true"] svg { color: var(--g-ok); }
    .sdq-problem-drawer__reqs li:not([data-covered="true"]) svg { color: var(--g-dust); }
    .sdq-problem-drawer__note { font-size: 13px; color: var(--g-dust) !important; }
  `;
  document.head.append(style);
}

export type MissionTab = 'goals' | 'problem';

export function mountProblemDrawer(container: HTMLElement, problem: Problem, options: ProblemDrawerOptions = {}): ProblemDrawer {
  injectStyles();

  const tab = document.createElement('button');
  tab.type = 'button';
  tab.className = 'sdq-problem-tab';
  tab.setAttribute('data-testid', 'problem-tab');

  const root = document.createElement('aside');
  root.className = 'sdq-problem-drawer';
  root.setAttribute('data-testid', 'problem-drawer');
  root.setAttribute('role', 'dialog');

  const head = document.createElement('div');
  head.className = 'sdq-problem-drawer__head';
  const heading = document.createElement('h2');
  heading.id = `sdq-mission-${Math.random().toString(36).slice(2, 8)}`;
  root.setAttribute('aria-labelledby', heading.id);
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'sdq-problem-drawer__close';
  closeBtn.setAttribute('data-testid', 'problem-drawer-close');
  closeBtn.append(uiIcon('close'));
  head.append(heading, closeBtn);

  /* Aprender and Referência join this list when a mission has readings or a reference design (CANVAS-V2 §6). */
  const tabs: MissionTab[] = options.goals ? ['goals', 'problem'] : ['problem'];
  let selected: MissionTab = tabs[0]!;
  const tablist = document.createElement('div');
  tablist.className = 'sdq-problem-drawer__tabs';
  tablist.setAttribute('role', 'tablist');
  tablist.hidden = tabs.length < 2;

  const body = document.createElement('div');
  body.className = 'sdq-problem-drawer__body';
  body.setAttribute('data-testid', 'problem-drawer-body');
  root.append(head, tablist, body);

  const render = (): void => {
    const copy = localizeProblem(problem, getLocale());
    tab.textContent = t('problem.tab');
    heading.textContent = t('mission.sheet.title');
    closeBtn.setAttribute('aria-label', t('mission.close'));
    closeBtn.title = t('mission.close');
    tablist.replaceChildren(
      ...tabs.map((id) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', String(id === selected));
        b.setAttribute('data-testid', `mission-tab-${id}`);
        b.textContent = id === 'goals' ? t('goals.tab') : tabs.length > 1 ? t('goals.problemTab') : t('problem.heading');
        b.addEventListener('click', () => {
          selected = id;
          render();
        });
        return b;
      }),
    );
    if (selected === 'goals' && options.goals) {
      body.replaceChildren(options.goals.root);
      return;
    }
    const title = document.createElement('h3');
    title.textContent = copy.title;
    const description = document.createElement('p');
    description.textContent = copy.description;
    const constraintsHeading = document.createElement('h4');
    constraintsHeading.textContent = t('problem.constraints');
    const list = document.createElement('ul');
    for (const constraint of copy.constraints) {
      const item = document.createElement('li');
      item.textContent = constraint;
      list.append(item);
    }
    const parts: HTMLElement[] = [title, description, constraintsHeading, list];
    const requirements = options.getRequirements?.();
    if (requirements) {
      const { rows, covered } = requirementRows(requirements, options.getCoverage?.() ?? null);
      const reqHeading = document.createElement('h4');
      reqHeading.textContent = t('mission.requirements');
      if (covered != null && rows.length > 0) {
        const small = document.createElement('small');
        small.setAttribute('data-testid', 'mission-coverage');
        small.textContent = tReplace('mission.coverage', { n: covered, m: rows.length });
        reqHeading.append(small);
      }
      parts.push(reqHeading);
      if (rows.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'sdq-problem-drawer__note';
        empty.textContent = t('mission.requirementsEmpty');
        parts.push(empty);
      } else {
        const reqs = document.createElement('ul');
        reqs.className = 'sdq-problem-drawer__reqs';
        reqs.setAttribute('data-testid', 'mission-requirements');
        for (const row of rows) {
          const li = document.createElement('li');
          li.dataset.covered = row.covered == null ? 'unknown' : String(row.covered);
          const text = document.createElement('span');
          text.textContent = row.text;
          li.append(uiIcon(row.covered ? 'check' : 'circle'), text);
          reqs.append(li);
        }
        parts.push(reqs);
        if (covered == null) {
          const note = document.createElement('p');
          note.className = 'sdq-problem-drawer__note';
          note.textContent = t('mission.coverageLater');
          parts.push(note);
        }
      }
    }
    body.replaceChildren(...parts);
  };
  render();
  const onLocaleChange = (): void => {
    if (!root.isConnected) {
      window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
      return;
    }
    render();
  };
  window.addEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);

  let openState = false;
  const setOpen = (next: boolean): void => {
    if (next && !openState) render();
    openState = next;
    root.classList.toggle('sdq-problem-drawer--open', next);
    root.setAttribute('aria-hidden', String(!next));
  };
  setOpen(false);
  root.classList.add('sdq-problem-drawer--boot');
  const settle = (frames: number): void => {
    if (frames <= 0 || typeof requestAnimationFrame !== 'function') {
      root.classList.remove('sdq-problem-drawer--boot');
      return;
    }
    requestAnimationFrame(() => settle(frames - 1));
  };
  settle(3);

  tab.addEventListener('click', () => setOpen(!openState));
  closeBtn.addEventListener('click', () => {
    setOpen(false);
    options.onClose?.();
  });

  container.append(tab, root);

  return {
    root,
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!openState),
    isOpen: () => openState,
    refresh: render,
    selectTab: (id) => {
      if (!tabs.includes(id)) return;
      selected = id;
      render();
    },
    selectedTab: () => selected,
    destroy: () => {
      window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
      tab.remove();
      root.remove();
    },
  };
}
