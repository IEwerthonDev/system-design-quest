import { DECOY_PENALTY, type ContractReport } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { uiIcon } from '../theme/runes';

export interface ContractPanel {
  root: HTMLElement;
  render(report: ContractReport | null): void;
}

function injectStyles(): void {
  if (document.getElementById('sdq-contract-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-contract-styles';
  style.textContent = `
    .sdq-contract { display: grid; gap: 8px; padding: 0 0 14px; margin: 0 0 14px; border-bottom: 1px solid var(--g-line-iron); }
    .sdq-contract[hidden] { display: none; }
    .sdq-contract h3 { margin: 0; display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font: 700 16px var(--g-font-body); color: var(--g-bone); }
    .sdq-contract h3 small { font: 600 13px var(--g-font-mono); color: var(--g-ash); font-variant-numeric: tabular-nums; }
    .sdq-contract__sub { margin: 0; font: 400 13px/1.4 var(--g-font-body); color: var(--g-dust); }
    .sdq-contract ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
    .sdq-contract li { display: grid; grid-template-columns: 18px 1fr; gap: 2px 8px; align-items: start; font: 400 14px/1.35 var(--g-font-body); color: var(--g-bone); }
    .sdq-contract li svg { width: 16px; height: 16px; margin-top: 2px; color: var(--g-dust); }
    .sdq-contract li[data-status="covered"] svg { color: var(--g-ok); }
    .sdq-contract li[data-status="partial"] svg { color: var(--g-warn); }
    .sdq-contract li[data-status="out_of_scope"] { color: var(--g-ash); }
    .sdq-contract li[data-status="out_of_scope"] svg { color: var(--g-warn); }
    .sdq-contract__state { grid-column: 2; font: 600 12px var(--g-font-body); color: var(--g-dust); }
    .sdq-contract li[data-status="covered"] .sdq-contract__state { color: var(--g-ok); }
    .sdq-contract__why { grid-column: 2; margin: 0; font: 400 13px/1.4 var(--g-font-body); color: var(--g-ash); }
    .sdq-contract__empty { margin: 0; font: 400 14px/1.4 var(--g-font-body); color: var(--g-warn); }
  `;
  document.head.append(style);
}

const ICON: Record<string, 'check' | 'circle' | 'close'> = { covered: 'check', partial: 'circle', missing: 'circle', out_of_scope: 'close' };

/** "Seu contrato" (F1): each promised requirement as a live goal, measured on the drawing. */
export function mountContractPanel(): ContractPanel {
  injectStyles();
  const root = document.createElement('section');
  root.className = 'sdq-contract';
  root.setAttribute('data-testid', 'contract-goals');
  root.hidden = true;

  const render = (report: ContractReport | null): void => {
    root.hidden = !report?.applicable;
    if (!report?.applicable) return;
    const title = document.createElement('h3');
    title.textContent = t('contract.title');
    const inScope = report.clauses.filter((c) => c.status !== 'out_of_scope');
    const kept = inScope.filter((c) => c.status === 'covered').length;
    if (inScope.length > 0) {
      const count = document.createElement('small');
      count.setAttribute('data-testid', 'contract-count');
      count.textContent = tReplace('contract.count', { n: kept, m: inScope.length });
      title.append(count);
    }
    const sub = document.createElement('p');
    sub.className = 'sdq-contract__sub';
    sub.textContent = t('contract.sub');
    const parts: HTMLElement[] = [title, sub];
    if (report.clauses.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'sdq-contract__empty';
      empty.setAttribute('data-testid', 'contract-empty');
      empty.textContent = t('contract.empty');
      parts.push(empty);
    } else {
      const list = document.createElement('ul');
      list.setAttribute('data-testid', 'contract-list');
      for (const clause of report.clauses) {
        const li = document.createElement('li');
        li.dataset.status = clause.status;
        li.dataset.source = clause.source;
        const text = document.createElement('span');
        text.textContent = clause.text;
        const state = document.createElement('span');
        state.className = 'sdq-contract__state';
        state.textContent = t(`contract.status.${clause.status}`);
        li.append(uiIcon(ICON[clause.status] ?? 'circle'), text, state);
        if (clause.status === 'out_of_scope') {
          const why = document.createElement('p');
          why.className = 'sdq-contract__why';
          why.textContent = tReplace('contract.decoyNote', { n: DECOY_PENALTY });
          li.append(why);
        }
        list.append(li);
      }
      parts.push(list);
    }
    root.replaceChildren(...parts);
  };

  return { root, render };
}
