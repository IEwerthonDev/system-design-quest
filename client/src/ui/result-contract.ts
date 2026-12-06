import { DECOY_PENALTY, type ContractClause, type ContractReport } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { uiIcon } from '../theme/runes';

function injectStyles(): void {
  if (document.getElementById('sdq-result-contract-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-result-contract-styles';
  style.textContent = `
    .sdq-rcontract { display: grid; gap: 12px; }
    .sdq-rcontract__score { margin: 0; font: 600 14px var(--g-font-mono); color: var(--g-ash); font-variant-numeric: tabular-nums; }
    .sdq-rcontract h4 { margin: 4px 0 0; font: 700 15px var(--g-font-body); color: var(--g-bone); }
    .sdq-rcontract ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    .sdq-rcontract li { display: grid; grid-template-columns: 18px 1fr auto; gap: 2px 10px; align-items: start; padding: 8px 10px; border-radius: var(--g-r-ctl, 4px); background: var(--g-stone); font: 400 14px/1.4 var(--g-font-body); color: var(--g-bone); }
    .sdq-rcontract li svg { width: 16px; height: 16px; margin-top: 2px; color: var(--g-dust); }
    .sdq-rcontract li[data-status="covered"] svg { color: var(--g-ok); }
    .sdq-rcontract li[data-status="out_of_scope"] svg, .sdq-rcontract li[data-status="partial"] svg { color: var(--g-warn); }
    .sdq-rcontract__state { font: 600 12px var(--g-font-body); color: var(--g-dust); white-space: nowrap; }
    .sdq-rcontract li[data-status="covered"] .sdq-rcontract__state { color: var(--g-ok); }
    .sdq-rcontract li[data-status="missing"] .sdq-rcontract__state { color: var(--g-hot, var(--g-warn)); }
    .sdq-rcontract__why { grid-column: 2 / 4; margin: 0; color: var(--g-ash); font-size: 13px; }
    .sdq-rcontract__none { margin: 0; color: var(--g-ash); }
  `;
  document.head.append(style);
}

function row(clause: ContractClause): HTMLLIElement {
  const li = document.createElement('li');
  li.dataset.status = clause.status;
  const text = document.createElement('span');
  text.textContent = clause.source === 'custom' ? `${clause.text} (${t('contract.result.custom')})` : clause.text;
  const state = document.createElement('span');
  state.className = 'sdq-rcontract__state';
  state.textContent = clause.status === 'out_of_scope' ? tReplace('contract.result.decoyCost', { n: DECOY_PENALTY }) : t(`contract.status.${clause.status}`);
  li.append(uiIcon(clause.status === 'covered' ? 'check' : clause.status === 'out_of_scope' ? 'close' : 'circle'), text, state);
  if (clause.status === 'out_of_scope' && clause.explanation) {
    const why = document.createElement('p');
    why.className = 'sdq-rcontract__why';
    why.textContent = clause.explanation;
    li.append(why);
  }
  return li;
}

function list(testId: string, title: string, items: HTMLLIElement[]): HTMLElement[] {
  if (items.length === 0) return [];
  const h = document.createElement('h4');
  h.textContent = title;
  const ul = document.createElement('ul');
  ul.setAttribute('data-testid', testId);
  ul.append(...items);
  return [h, ul];
}

export function contractScoreLine(report: ContractReport, testId = 'result-contract-score'): HTMLElement {
  injectStyles();
  const p = document.createElement('p');
  p.className = 'sdq-rcontract__score';
  p.setAttribute('data-testid', testId);
  p.textContent = tReplace('contract.result.score', { score: report.score });
  return p;
}

/** "Prometido × entregue" (F1): each promise against the drawing, what was skipped and what nobody asked for. */
export function createResultContract(report: ContractReport): HTMLElement {
  injectStyles();
  const section = document.createElement('section');
  section.className = 'sdq-rcontract';
  section.setAttribute('data-testid', 'result-contract');
  const title = document.createElement('h3');
  title.className = 'sdq-result__section-title';
  title.textContent = t('contract.result.title');
  const promised = report.clauses.filter((c) => c.status !== 'out_of_scope');
  const decoys = report.clauses.filter((c) => c.status === 'out_of_scope');
  const parts: HTMLElement[] = [title, contractScoreLine(report)];
  if (report.clauses.length === 0) {
    const none = document.createElement('p');
    none.className = 'sdq-rcontract__none';
    none.textContent = t('contract.result.none');
    parts.push(none);
  } else if (promised.length > 0 && promised.every((c) => c.status === 'covered')) {
    const ok = document.createElement('p');
    ok.className = 'sdq-rcontract__none';
    ok.textContent = t('contract.result.allKept');
    parts.push(ok);
  }
  parts.push(...list('result-contract-promised', t('contract.result.promised'), promised.map(row)));
  parts.push(...list('result-contract-decoys', t('contract.result.decoys'), decoys.map(row)));
  parts.push(
    ...list(
      'result-contract-skipped',
      t('contract.result.skipped'),
      report.skipped.map((s) => {
        const li = document.createElement('li');
        li.dataset.status = 'skipped';
        const text = document.createElement('span');
        text.textContent = s.text;
        li.append(uiIcon('circle'), text, document.createElement('span'));
        return li;
      }),
    ),
  );
  section.append(...parts);
  return section;
}
