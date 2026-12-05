import { formatUsd, type CostBudgetReport, type Locale } from '@sdq/shared';
import { t } from '../i18n/t';
import { uiIcon } from '../theme/runes';
import { MQ } from './breakpoints';

/** Cost per month at the quest's reference workload against its cap (AD-051, DESIGN §B.4). */
export interface BudgetPurse {
  root: HTMLElement;
  update(report: CostBudgetReport | null, locale: Locale): void;
  destroy(): void;
}

export type PurseState = 'ok' | 'warn' | 'hot';

/** Cost only: whether the design holds the mission load is told by the canvas status line (CANVAS-V2 §1.5). */
export function purseState(report: Pick<CostBudgetReport, 'ratio'>): PurseState {
  if (report.ratio > 1) return 'hot';
  if (report.ratio >= 0.85) return 'warn';
  return 'ok';
}

/** The bar spans 0 → 1.2 × cap (or the cost, when higher) so the cap tick stays visible. */
export function purseScale(report: Pick<CostBudgetReport, 'costUsd' | 'capUsd'>): { fillPct: number; tickPct: number } {
  const span = Math.max(report.capUsd * 1.2, report.costUsd, 1);
  return {
    fillPct: Math.round((Math.min(report.costUsd, span) / span) * 1000) / 10,
    tickPct: Math.round((report.capUsd / span) * 1000) / 10,
  };
}

function injectStyles(): void {
  if (document.getElementById('sdq-budget-purse-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-budget-purse-styles';
  style.textContent = `
    .sdq-purse { display: inline-grid; grid-template-columns: auto auto; align-items: baseline; column-gap: 8px; row-gap: 4px; white-space: nowrap; }
    .sdq-purse[hidden] { display: none; }
    .sdq-purse__label { font: 500 13px var(--g-font-body); color: var(--g-ash); }
    .sdq-purse__value { font: 600 14px var(--g-font-mono); color: var(--g-bone); font-variant-numeric: tabular-nums; }
    .sdq-purse__bar { grid-column: 1 / -1; position: relative; height: 4px; background: var(--g-stone-hi); border-radius: 2px; }
    .sdq-purse__fill { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 2px; background: var(--g-ok); }
    .sdq-purse__tick { position: absolute; top: -3px; bottom: -3px; width: 2px; background: var(--g-bone); }
    .sdq-purse[data-state="warn"] .sdq-purse__fill { background: var(--g-warn); }
    .sdq-purse[data-state="hot"] .sdq-purse__fill { background: var(--g-hot); }
    .sdq-purse[data-state="hot"] .sdq-purse__value { color: var(--g-hot); }
    .sdq-purse svg { display: none; }
    .sdq-purse__short { display: none; font: 600 13px var(--g-font-mono); color: var(--g-bone); font-variant-numeric: tabular-nums; }
    @media ${MQ.touch} {
      .sdq-purse { grid-template-columns: auto auto; column-gap: 4px; }
      .sdq-purse__label, .sdq-purse__value { display: none; }
      .sdq-purse__short { display: inline; }
      .sdq-purse[data-state="hot"] .sdq-purse__short { color: var(--g-hot); }
      .sdq-purse svg { display: inline-block; width: 14px; height: 14px; color: var(--g-unique); align-self: center; }
    }
  `;
  document.head.append(style);
}

function compactUsd(value: number, locale: Locale): string {
  if (value < 1000) return formatUsd(value, locale);
  const k = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: 1 }).format(value / 1000);
  return `$${k}k`;
}

export function mountBudgetPurse(host: HTMLElement): BudgetPurse {
  injectStyles();
  const root = document.createElement('div');
  root.className = 'sdq-purse';
  root.setAttribute('data-testid', 'budget-purse');
  root.setAttribute('role', 'meter');
  root.setAttribute('aria-valuemin', '0');
  root.hidden = true;
  const icon = uiIcon('coin');
  const label = document.createElement('span');
  label.className = 'sdq-purse__label';
  const value = document.createElement('span');
  value.className = 'sdq-purse__value';
  value.setAttribute('data-testid', 'budget-purse-value');
  const short = document.createElement('span');
  short.className = 'sdq-purse__short';
  short.setAttribute('aria-hidden', 'true');
  const bar = document.createElement('span');
  bar.className = 'sdq-purse__bar';
  bar.setAttribute('aria-hidden', 'true');
  const fill = document.createElement('span');
  fill.className = 'sdq-purse__fill';
  const tick = document.createElement('span');
  tick.className = 'sdq-purse__tick';
  bar.append(fill, tick);
  const head = document.createElement('span');
  head.style.display = 'contents';
  head.append(icon, label);
  root.append(head, value, short, bar);
  host.prepend(root);

  return {
    root,
    update(report, locale) {
      root.hidden = report == null;
      if (!report) return;
      const cost = formatUsd(report.costUsd, locale);
      const cap = formatUsd(report.capUsd, locale);
      const text = `${cost} / ${cap}`;
      label.textContent = t('budget.purse.label');
      value.textContent = text;
      value.dataset.compact = `${compactUsd(report.costUsd, locale)}/${compactUsd(report.capUsd, locale)}`;
      short.textContent = value.dataset.compact;
      const state = purseState(report);
      root.dataset.state = state;
      root.setAttribute('aria-valuenow', String(report.costUsd));
      root.setAttribute('aria-valuemax', String(report.capUsd));
      root.setAttribute('aria-valuetext', text);
      root.setAttribute('aria-label', t('budget.purse.aria'));
      const rps = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR').format(
        report.workload.readRps + report.workload.writeRps,
      );
      root.title = t('budget.purse.title').replace('{rps}', rps).replace('{cap}', cap);
      const { fillPct, tickPct } = purseScale(report);
      fill.style.width = `${fillPct}%`;
      tick.style.left = `${tickPct}%`;
    },
    destroy() {
      root.remove();
    },
  };
}
