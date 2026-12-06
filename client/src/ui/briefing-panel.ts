import { t, tReplace } from '../i18n/t';
import { formatUsd, type Difficulty, type Problem, type ProblemMetrics } from '@sdq/shared';
import { getLocale } from '../i18n/locale';
import { getMetricExplanation } from './glossary';

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: 'Fácil',
  medium: 'Médio',
  hard: 'Difícil',
};

export interface BriefingPanelCallbacks {
  onStart: () => void;
  /** XP the quest is worth on a perfect first PASS (F3); omitted → no XP tile. */
  xpPreview?: (problem: Problem) => number | null;
}

export interface BriefingRenderOptions {
  /**
   * v2 missions before the napkin estimate: the scale answers (peak RPS, writes, storage) stay hidden so the
   * briefing does not give the estimate away (MISSOES-V2 §2.1).
   */
  hideScale?: boolean;
}

export interface BriefingPanel {
  root: HTMLElement;
  render(problem: Problem, options?: BriefingRenderOptions): void;
}

/** Metrics the napkin estimate asks the player to work out; the inputs (DAU, read/write ratio) stay visible. */
const SCALE_ANSWER_LABELS = new Set(['Read RPS (pico)', 'Write RPS (pico)', 'RPS (pico)', 'Storage']);

export function isScaleAnswer(label: string): boolean {
  return SCALE_ANSWER_LABELS.has(label);
}

export function formatCompactNumber(value: number): string {
  if (value >= 1_000_000_000) {
    return `${value / 1_000_000_000}B`;
  }
  if (value >= 1_000_000) {
    return `${value / 1_000_000}M`;
  }
  if (value >= 1_000) {
    return `${value / 1_000}k`;
  }
  return String(value);
}

export function buildMetricEntries(metrics: ProblemMetrics): Array<{ label: string; value: string }> {
  const entries: Array<{ label: string; value: string }> = [];

  if (metrics.dau !== undefined) {
    entries.push({ label: 'DAU', value: formatCompactNumber(metrics.dau) });
  }
  if (metrics.readRps !== undefined) {
    entries.push({ label: 'Read RPS (pico)', value: formatCompactNumber(metrics.readRps) });
  }
  if (metrics.writeRps !== undefined) {
    entries.push({ label: 'Write RPS (pico)', value: formatCompactNumber(metrics.writeRps) });
  }
  if (metrics.rps !== undefined) {
    entries.push({ label: 'RPS (pico)', value: formatCompactNumber(metrics.rps) });
  }
  if (metrics.readWriteRatio) {
    entries.push({ label: 'Read/Write', value: metrics.readWriteRatio });
  }
  if (metrics.storageGb !== undefined) {
    entries.push({ label: 'Storage', value: `${formatCompactNumber(metrics.storageGb)} GB` });
  }

  return entries;
}

export function difficultyLabel(difficulty: Difficulty): string {
  return t(`difficulty.${difficulty}`);
}

function displayMetricLabel(label: string): string {
  return label.replace('(pico)', `(${t('briefing.peak')})`);
}

export function metricLabelToTestId(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function createMetricCard(entry: { label: string; value: string }): HTMLElement {
  const metric = document.createElement('div');
  metric.className = 'sdq-briefing__metric';
  metric.setAttribute('data-testid', `briefing-metric-${metricLabelToTestId(entry.label)}`);

  const labelRow = document.createElement('div');
  labelRow.className = 'sdq-briefing__metric-label-row';

  const label = document.createElement('span');
  label.className = 'sdq-briefing__metric-label';
  label.textContent = displayMetricLabel(entry.label);
  labelRow.append(label);

  const explanation = getMetricExplanation(entry.label);
  if (explanation) {
    const helpButton = document.createElement('button');
    helpButton.type = 'button';
    helpButton.className = 'sdq-briefing__metric-help';
    helpButton.setAttribute('data-testid', `briefing-metric-help-${metricLabelToTestId(entry.label)}`);
    helpButton.setAttribute('aria-label', tReplace('briefing.explain', { label: displayMetricLabel(entry.label) }));
    helpButton.setAttribute('aria-expanded', 'false');
    helpButton.textContent = '?';

    const explanationEl = document.createElement('p');
    explanationEl.className = 'sdq-briefing__metric-explanation';
    explanationEl.setAttribute(
      'data-testid',
      `briefing-metric-explanation-${metricLabelToTestId(entry.label)}`,
    );
    explanationEl.hidden = true;
    explanationEl.textContent = explanation;

    helpButton.addEventListener('click', () => {
      const isVisible = !explanationEl.hidden;
      explanationEl.hidden = isVisible;
      helpButton.setAttribute('aria-expanded', String(!isVisible));
    });

    labelRow.append(helpButton);
    metric.append(labelRow, explanationEl);
  } else {
    metric.append(labelRow);
  }

  const value = document.createElement('span');
  value.className = 'sdq-briefing__metric-value';
  value.textContent = entry.value;
  metric.append(value);

  return metric;
}

function injectBriefingStyles(root: HTMLElement): void {
  if (document.getElementById('sdq-briefing-styles')) {
    return;
  }

  const style = document.createElement('style');
  style.id = 'sdq-briefing-styles';
  style.textContent = `
    .sdq-briefing {
      position: fixed;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: max(16px, env(safe-area-inset-top)) 16px 24px;
      background: var(--sdq-bg-overlay, rgba(6, 5, 9,0.94));
      z-index: 15;
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
    }
    .sdq-briefing__card {
      position: relative;
      width: min(760px, 100%);
      background: var(--g-crypt);
      border: 1px solid var(--g-line-gold);
      border-radius: var(--g-r-panel);
      padding: 32px 32px 28px;
      color: var(--g-bone);
      font-family: var(--g-font-body);
    }
    .sdq-briefing__corners { position: absolute; inset: 0; pointer-events: none; }
    .sdq-briefing__corners i {
      position: absolute; width: 16px; height: 16px;
      background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='none' stroke='%23c8a15a' stroke-width='1.2'%3E%3Cpath d='M1 11V1h10'/%3E%3Cpath d='M4 4h2.5v2.5H4z' fill='%23c8a15a' transform='rotate(45 5.25 5.25)'/%3E%3C/svg%3E") center / 16px no-repeat;
    }
    .sdq-briefing__corners i:nth-child(1) { top: 0; left: 0; }
    .sdq-briefing__corners i:nth-child(2) { top: 0; right: 0; transform: scaleX(-1); }
    .sdq-briefing__corners i:nth-child(3) { bottom: 0; left: 0; transform: scaleY(-1); }
    .sdq-briefing__corners i:nth-child(4) { bottom: 0; right: 0; transform: scale(-1, -1); }
    .sdq-briefing__badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font: 500 15px var(--g-font-body);
      color: var(--g-ash);
      margin-bottom: 16px;
    }
    .sdq-briefing__badge::before { content: ""; width: 8px; height: 8px; transform: rotate(45deg); background: currentColor; }
    .sdq-briefing__badge--easy::before { background: var(--g-ok); }
    .sdq-briefing__badge--medium::before { background: var(--g-warn); }
    .sdq-briefing__badge--hard::before { background: var(--g-hot); }
    .sdq-briefing__title {
      font: 700 40px/1.05 var(--g-font-display);
      margin: 0 0 6px;
      text-wrap: balance;
    }
    @media (max-width: 900px) {
      .sdq-briefing__card { padding: 22px 18px; }
      .sdq-briefing__title { font-size: 32px; }
    }
    .sdq-briefing__description {
      font-size: 15px;
      line-height: 1.6;
      color: var(--sdq-text-muted);
      margin: 0 0 18px;
    }
    .sdq-briefing__section-title {
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0;
      color: var(--sdq-text-muted);
      margin-bottom: 10px;
    }
    .sdq-briefing__metrics {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      gap: 10px;
      margin-bottom: 18px;
    }
    .sdq-briefing__metrics[hidden], .sdq-briefing__scale-note[hidden] { display: none; }
    .sdq-briefing__scale-note {
      margin: 0 0 18px;
      font-size: 14px;
      line-height: 1.45;
      color: var(--g-ash);
    }
    .sdq-briefing__metric {
      background: var(--g-stone);
      border: 0;
      border-radius: var(--g-r-panel);
      padding: 10px 12px;
    }
    .sdq-briefing__metric-label-row {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 4px;
    }
    .sdq-briefing__metric-label {
      font: 500 13px var(--g-font-body);
      color: var(--g-dust);
    }
    .sdq-briefing__metric-help {
      position: relative;
      width: 20px;
      height: 20px;
      padding: 0;
      border-radius: 50%;
      border: 1px solid var(--sdq-border-strong);
      background: var(--sdq-bg-elevated);
      color: var(--sdq-accent);
      font: 700 11px var(--sdq-font);
      line-height: 1;
      cursor: pointer;
    }
    .sdq-briefing__metric-help::after { content: ""; position: absolute; inset: -12px; }
    .sdq-briefing__metric-help:hover {
      background: var(--g-stone-hi);
      border-color: var(--g-arcane-hi);
    }
    .sdq-briefing__metric-explanation {
      margin: 0 0 8px;
      font-size: 13px;
      line-height: 1.45;
      color: var(--sdq-text-muted);
    }
    .sdq-briefing__metric-value {
      font: 600 20px/1.1 var(--g-font-mono);
      font-variant-numeric: tabular-nums;
    }
    .sdq-briefing__reward {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 6px 20px;
      margin: 0 0 18px;
      padding: 10px 12px;
      border: 1px solid var(--g-line-iron);
      border-radius: var(--g-r-panel);
    }
    .sdq-briefing__reward[hidden] { display: none; }
    .sdq-briefing__reward-item { display: inline-flex; align-items: baseline; gap: 6px; }
    .sdq-briefing__reward-label { font: 500 13px var(--g-font-body); color: var(--g-dust); }
    .sdq-briefing__reward-value { font: 600 16px var(--g-font-mono); color: var(--g-unique); font-variant-numeric: tabular-nums; }
    .sdq-briefing__reward-value--xp { color: var(--g-arcane); }
    .sdq-briefing__reward-rule { flex-basis: 100%; margin: 0; font-size: 14px; line-height: 1.45; color: var(--g-ash); }
    .sdq-briefing__tags {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 22px;
    }
    .sdq-briefing__tag {
      font: 500 12px/1.2 var(--g-font-mono);
      padding: 4px 8px;
      border-radius: var(--g-r-ctl);
      background: transparent;
      color: var(--g-dust);
      border: 1px solid var(--g-line-iron);
    }
    .sdq-briefing__start {
      width: 100%;
      border: 1px solid var(--g-parchment);
      background: var(--g-parchment);
      color: var(--g-ink);
      border-radius: var(--g-r-ctl);
      padding: 0 16px;
      font: 700 17px var(--g-font-body);
      cursor: pointer;
      min-height: 52px;
      touch-action: manipulation;
    }
    .sdq-briefing__start:hover {
      background: var(--g-parchment-hi);
    }
  `;
  root.append(style);
}

export function mountBriefingPanel(
  container: HTMLElement,
  callbacks: BriefingPanelCallbacks,
): BriefingPanel {
  injectBriefingStyles(document.head);

  const panel = document.createElement('aside');
  panel.className = 'sdq-briefing';
  panel.setAttribute('data-testid', 'briefing-panel');

  const card = document.createElement('div');
  card.className = 'sdq-briefing__card';

  const badge = document.createElement('span');
  badge.className = 'sdq-briefing__badge';
  badge.setAttribute('data-testid', 'briefing-badge');

  const title = document.createElement('h1');
  title.className = 'sdq-briefing__title';
  title.setAttribute('data-testid', 'briefing-title');

  const description = document.createElement('p');
  description.className = 'sdq-briefing__description';
  description.setAttribute('data-testid', 'briefing-description');

  const metricsTitle = document.createElement('div');
  metricsTitle.className = 'sdq-briefing__section-title';
  metricsTitle.textContent = t('briefing.metrics');

  const metricsGrid = document.createElement('div');
  metricsGrid.className = 'sdq-briefing__metrics';
  metricsGrid.setAttribute('data-testid', 'briefing-metrics');

  const scaleNote = document.createElement('p');
  scaleNote.className = 'sdq-briefing__scale-note';
  scaleNote.setAttribute('data-testid', 'briefing-scale-hidden');
  scaleNote.hidden = true;

  const reward = document.createElement('div');
  reward.className = 'sdq-briefing__reward';
  reward.setAttribute('data-testid', 'briefing-reward');
  reward.hidden = true;

  const tagsTitle = document.createElement('div');
  tagsTitle.className = 'sdq-briefing__section-title';
  tagsTitle.textContent = t('briefing.tags');

  const tagsContainer = document.createElement('div');
  tagsContainer.className = 'sdq-briefing__tags';
  tagsContainer.setAttribute('data-testid', 'briefing-tags');

  const startButton = document.createElement('button');
  startButton.type = 'button';
  startButton.className = 'sdq-briefing__start';
  startButton.setAttribute('data-testid', 'briefing-start');
  startButton.textContent = t('briefing.start');

  const corners = document.createElement('span');
  corners.className = 'sdq-briefing__corners';
  corners.setAttribute('aria-hidden', 'true');
  corners.append(...[0, 1, 2, 3].map(() => document.createElement('i')));
  card.append(
    corners,
    title,
    badge,
    description,
    metricsTitle,
    metricsGrid,
    scaleNote,
    reward,
    tagsTitle,
    tagsContainer,
    startButton,
  );
  panel.append(card);
  container.append(panel);

  startButton.addEventListener('click', () => {
    callbacks.onStart();
  });

  const rewardItem = (labelText: string, valueText: string, testId: string, extraClass = ''): HTMLElement => {
    const item = document.createElement('span');
    item.className = 'sdq-briefing__reward-item';
    item.setAttribute('data-testid', testId);
    const label = document.createElement('span');
    label.className = 'sdq-briefing__reward-label';
    label.textContent = labelText;
    const value = document.createElement('span');
    value.className = `sdq-briefing__reward-value ${extraClass}`.trim();
    value.textContent = valueText;
    item.append(label, value);
    return item;
  };

  const renderReward = (problem: Problem, hideScale: boolean): void => {
    reward.replaceChildren();
    const locale = getLocale();
    const xp = callbacks.xpPreview?.(problem) ?? null;
    if (xp != null) {
      reward.append(rewardItem(t('xp.reward'), `+${xp} XP`, 'briefing-xp', 'sdq-briefing__reward-value--xp'));
    }
    const budget = problem.costBudget;
    if (budget) {
      reward.append(
        rewardItem(
          t('budget.briefing.label'),
          t('budget.briefing.value').replace('{usd}', formatUsd(budget.monthlyUsd, locale)),
          'briefing-budget',
        ),
      );
      const rule = document.createElement('p');
      rule.className = 'sdq-briefing__reward-rule';
      rule.setAttribute('data-testid', 'briefing-budget-rule');
      const rps = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR').format(budget.workload.readRps + budget.workload.writeRps);
      rule.textContent = hideScale
        ? t(budget.enforcement === 'hard' ? 'briefing.budgetRule.hardHidden' : 'briefing.budgetRule.softHidden')
        : t(budget.enforcement === 'hard' ? 'budget.briefing.rule.hard' : 'budget.briefing.rule.soft').replace('{rps}', rps);
      reward.append(rule);
    }
    reward.hidden = reward.childElementCount === 0;
  };

  const render = (problem: Problem, options: BriefingRenderOptions = {}): void => {
    const hideScale = options.hideScale === true;
    badge.className = `sdq-briefing__badge sdq-briefing__badge--${problem.difficulty}`;
    badge.textContent = difficultyLabel(problem.difficulty);
    title.textContent = problem.title;
    description.textContent = problem.description;

    metricsGrid.replaceChildren();
    const entries = buildMetricEntries(problem.metrics);
    const shown = hideScale ? entries.filter((entry) => !isScaleAnswer(entry.label)) : entries;
    for (const entry of shown) {
      metricsGrid.append(createMetricCard(entry));
    }
    metricsGrid.hidden = shown.length === 0;
    scaleNote.hidden = !hideScale || shown.length === entries.length;
    scaleNote.textContent = scaleNote.hidden ? '' : t('briefing.scaleHidden');

    renderReward(problem, hideScale);

    tagsContainer.replaceChildren();
    for (const tag of problem.tags) {
      const tagEl = document.createElement('span');
      tagEl.className = 'sdq-briefing__tag';
      tagEl.textContent = tag;
      tagsContainer.append(tagEl);
    }
  };

  return { root: panel, render };
}
