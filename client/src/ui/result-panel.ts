import type { FeedbackItem, JudgeResult, ReqCoverageItem, Verdict } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';

export const VERDICT_LABELS: Record<Verdict, string> = {
  PASS: 'Aprovado',
  PARTIAL: 'Parcial',
  FAIL: 'Reprovado',
};

export const REQUIREMENT_STATUS_LABELS: Record<ReqCoverageItem['status'], string> = {
  covered: 'Coberto',
  partial: 'Parcial',
  missing: 'Faltando',
};

export const REQUIREMENT_TYPE_LABELS: Record<ReqCoverageItem['type'], string> = {
  functional: 'Funcional',
  nonFunctional: 'Não funcional',
};

export interface ResultPanelOptions {
  beginnerMode: boolean;
  onToggleBeginner: (enabled: boolean) => void;
  onOpenSessions?: () => void | Promise<void>;
}

export interface ResultPanel {
  root: HTMLElement;
  render(result: JudgeResult): void;
  setBeginnerMode(enabled: boolean): void;
  isDetailsExpanded(): boolean;
  attachSection(section: HTMLElement): void;
}

export function getCollapsedSummary(result: JudgeResult, beginnerMode: boolean): string {
  if (beginnerMode) {
    return result.summary;
  }

  return result.judgeDebate.consensus || result.summary;
}

function injectResultStyles(root: HTMLElement): void {
  if (document.getElementById('sdq-result-styles')) {
    return;
  }

  const style = document.createElement('style');
  style.id = 'sdq-result-styles';
  style.textContent = `
    .sdq-result {
      position: fixed;
      top: 0;
      right: 0;
      bottom: 0;
      left: auto;
      width: min(420px, 100vw);
      max-width: 100%;
      display: flex;
      align-items: stretch;
      justify-content: flex-start;
      padding: 0;
      background: var(--sdq-bg-overlay);
      border-left: 1px solid var(--sdq-border);
      z-index: 15;
      overflow: hidden;
      box-shadow: -8px 0 24px rgba(0, 0, 0, 0.35);
    }
    .sdq-result__card {
      width: 100%;
      height: 100%;
      overflow-y: auto;
      background: var(--sdq-bg-elevated);
      border: none;
      border-radius: 0;
      padding: 20px 18px 28px;
      color: var(--sdq-text);
      font-family: var(--sdq-font);
    }
    .sdq-result__header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
      margin-bottom: 16px;
    }
    .sdq-result__badge {
      display: inline-flex;
      align-items: center;
      border-radius: var(--sdq-radius-sm);
      padding: 4px 12px;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0;
    }
    .sdq-result__badge--pass {
      background: rgba(34, 197, 94, 0.18);
      color: var(--sdq-success);
      border: 1px solid rgba(34, 197, 94, 0.45);
    }
    .sdq-result__badge--partial {
      background: rgba(234, 179, 8, 0.18);
      color: var(--sdq-warning);
      border: 1px solid rgba(234, 179, 8, 0.45);
    }
    .sdq-result__badge--fail {
      background: rgba(239, 68, 68, 0.18);
      color: var(--sdq-danger);
      border: 1px solid rgba(239, 68, 68, 0.45);
    }
    .sdq-result__score {
      font-size: 28px;
      font-weight: 700;
      color: var(--sdq-text);
    }
    .sdq-result__score-label {
      font-size: 13px;
      color: var(--sdq-text-muted);
      margin-left: 4px;
    }
    .sdq-result__controls {
      margin-left: auto;
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      color: var(--sdq-text-muted);
    }
    .sdq-result__toggle {
      accent-color: var(--sdq-accent);
    }
    .sdq-result__summary {
      margin: 0 0 12px;
      font-size: 15px;
      line-height: 1.55;
      color: var(--sdq-text);
    }
    .sdq-result__next-step {
      margin: 0 0 18px;
      padding: 12px 14px;
      border-radius: var(--sdq-radius-sm);
      background: var(--sdq-bg-surface);
      border: 1px solid var(--sdq-accent-muted);
      font-size: 14px;
      line-height: 1.5;
    }
    .sdq-result__next-step-label {
      display: block;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0;
      color: var(--sdq-accent);
      margin-bottom: 6px;
    }
    .sdq-result__details-toggle {
      border: 1px solid var(--sdq-border-strong);
      background: var(--sdq-bg-surface);
      color: var(--sdq-text);
      border-radius: var(--sdq-radius-sm);
      padding: 8px 14px;
      font: 600 13px var(--sdq-font);
      cursor: pointer;
      margin-bottom: 14px;
    }
    .sdq-result__details-toggle:hover {
      background: var(--sdq-bg-elevated);
    }
    .sdq-result__details {
      display: none;
      border-top: 1px solid var(--sdq-border);
      padding-top: 16px;
    }
    .sdq-result__details--expanded {
      display: block;
    }
    .sdq-result__sessions-btn {
      width: 100%;
      margin-top: 18px;
      border: 1px solid var(--sdq-accent-border);
      background: var(--sdq-accent-muted);
      color: var(--sdq-accent);
      border-radius: var(--sdq-radius-sm);
      padding: 12px 14px;
      font: 600 14px var(--sdq-font);
      cursor: pointer;
      touch-action: manipulation;
    }
    .sdq-result__sessions-btn:hover {
      background: rgba(196, 147, 234, 0.22);
    }
    .sdq-result__sessions-btn[hidden] {
      display: none !important;
    }
    .sdq-result__section {
      margin-bottom: 18px;
    }
    .sdq-result__section-title {
      margin: 0 0 10px;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0;
      color: var(--sdq-text-muted);
    }
    .sdq-result__item {
      margin-bottom: 10px;
      padding: 10px 12px;
      border-radius: var(--sdq-radius-sm);
      background: var(--sdq-bg-surface);
      border: 1px solid var(--sdq-border);
    }
    .sdq-result__item-title {
      margin: 0 0 6px;
      font-size: 14px;
      font-weight: 600;
      color: var(--sdq-text);
    }
    .sdq-result__item-body {
      margin: 0;
      font-size: 13px;
      line-height: 1.45;
      color: var(--sdq-text-muted);
    }
    .sdq-result__item-meta {
      margin: 6px 0 0;
      font-size: 12px;
      line-height: 1.45;
      color: var(--sdq-text-muted);
    }
    .sdq-result__coverage {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    .sdq-result__coverage th,
    .sdq-result__coverage td {
      border: 1px solid var(--sdq-border);
      padding: 8px 10px;
      text-align: left;
      vertical-align: top;
    }
    .sdq-result__coverage th {
      background: var(--sdq-bg-surface);
      color: var(--sdq-text-muted);
      font-size: 11px;
      letter-spacing: 0;
    }
    .sdq-result__debate-block {
      margin-bottom: 10px;
      padding: 10px 12px;
      border-radius: var(--sdq-radius-sm);
      background: var(--sdq-bg-surface);
      border: 1px solid var(--sdq-border);
    }
    .sdq-result__debate-label {
      display: block;
      margin-bottom: 6px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0;
      color: var(--sdq-accent);
    }
    .sdq-result__scale {
      margin: 0 0 16px;
      padding: 12px 14px;
      border-radius: var(--sdq-radius-sm);
      background: var(--sdq-bg-surface);
      border: 1px solid var(--sdq-border);
    }
    .sdq-result__scale-label {
      display: block;
      margin-bottom: 8px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0;
      color: var(--sdq-text-muted);
    }
    .sdq-result__scale-body {
      margin: 0;
      font-size: 13px;
      line-height: 1.5;
      color: var(--sdq-text);
      white-space: pre-wrap;
    }
    .sdq-result__empty {
      margin: 0;
      font-size: 13px;
      color: var(--sdq-text-subtle);
      font-style: italic;
    }
  `;
  root.append(style);
}

function verdictBadgeClass(verdict: Verdict): string {
  return `sdq-result__badge sdq-result__badge--${verdict.toLowerCase()}`;
}

function createFeedbackItems(
  items: FeedbackItem[],
  sectionTestId: string,
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'sdq-result__section';
  section.setAttribute('data-testid', sectionTestId);

  if (items.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'sdq-result__empty';
    empty.textContent = t('result.emptySection');
    section.append(empty);
    return section;
  }

  for (const item of items) {
    const card = document.createElement('article');
    card.className = 'sdq-result__item';

    const title = document.createElement('h4');
    title.className = 'sdq-result__item-title';
    title.textContent = item.title;

    const explanation = document.createElement('p');
    explanation.className = 'sdq-result__item-body';
    explanation.textContent = item.explanation;

    card.append(title, explanation);

    if (item.howToImprove || item.whyItMatters) {
      if (item.howToImprove) {
        const how = document.createElement('p');
        how.className = 'sdq-result__item-meta';
        how.setAttribute('data-testid', 'result-improvement-how');
        how.textContent = tReplace('result.howToImprove', { text: item.howToImprove });
        card.append(how);
      }

      if (item.whyItMatters) {
        const why = document.createElement('p');
        why.className = 'sdq-result__item-meta';
        why.setAttribute('data-testid', 'result-improvement-why');
        why.textContent = tReplace('result.why', { text: item.whyItMatters });
        card.append(why);
      }
    }

    section.append(card);
  }

  return section;
}

function createRequirementCoverage(items: ReqCoverageItem[]): HTMLElement {
  const section = document.createElement('section');
  section.className = 'sdq-result__section';
  section.setAttribute('data-testid', 'result-requirement-coverage');

  if (items.length === 0) {
    return section;
  }

  const title = document.createElement('h3');
  title.className = 'sdq-result__section-title';
  title.textContent = t('coverage.title');

  const table = document.createElement('table');
  table.className = 'sdq-result__coverage';

  const head = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (const key of ['coverage.colRequirement', 'coverage.colType', 'coverage.colStatus', 'coverage.colExplanation']) {
    const th = document.createElement('th');
    th.textContent = t(key);
    headRow.append(th);
  }
  head.append(headRow);
  const tbody = document.createElement('tbody');
  table.append(head, tbody);

  for (const item of items) {
    const row = document.createElement('tr');

    const requirementCell = document.createElement('td');
    requirementCell.textContent = item.requirement;

    const typeCell = document.createElement('td');
    typeCell.textContent = t(`coverage.${item.type}`);

    const statusCell = document.createElement('td');
    statusCell.textContent = t(`coverage.${item.status}`);

    const explanationCell = document.createElement('td');
    explanationCell.textContent = item.explanation;

    row.append(requirementCell, typeCell, statusCell, explanationCell);
    tbody.append(row);
  }

  section.append(title, table);
  return section;
}

function createDebateSection(result: JudgeResult): HTMLElement {
  const section = document.createElement('section');
  section.className = 'sdq-result__section';
  section.setAttribute('data-testid', 'result-debate');

  const title = document.createElement('h3');
  title.className = 'sdq-result__section-title';
  title.textContent = t('result.debate');

  const blocks: Array<{ testId: string; label: string; text: string }> = [
    { testId: 'result-debate-rigorous', label: t('result.judgeRigorous'), text: result.judgeDebate.rigorous },
    { testId: 'result-debate-pragmatic', label: t('result.judgePragmatic'), text: result.judgeDebate.pragmatic },
    { testId: 'result-debate-consensus', label: t('result.consensus'), text: result.judgeDebate.consensus },
  ];

  for (const block of blocks) {
    const wrapper = document.createElement('div');
    wrapper.className = 'sdq-result__debate-block';
    wrapper.setAttribute('data-testid', block.testId);

    const label = document.createElement('span');
    label.className = 'sdq-result__debate-label';
    label.textContent = block.label;

    const body = document.createElement('p');
    body.className = 'sdq-result__item-body';
    body.textContent = block.text;

    wrapper.append(label, body);
    section.append(wrapper);
  }

  return section;
}

export function mountResultPanel(
  container: HTMLElement,
  result: JudgeResult,
  options: ResultPanelOptions,
): ResultPanel {
  injectResultStyles(document.head);

  let beginnerMode = options.beginnerMode;
  let detailsExpanded = false;
  let currentResult = result;

  const panel = document.createElement('div');
  panel.className = 'sdq-result';
  panel.setAttribute('data-testid', 'judge-sidebar');

  const card = document.createElement('div');
  card.className = 'sdq-result__card';
  card.setAttribute('data-testid', 'result-panel');

  const header = document.createElement('div');
  header.className = 'sdq-result__header';

  const badge = document.createElement('span');
  badge.setAttribute('data-testid', 'result-verdict-badge');

  const score = document.createElement('div');
  score.setAttribute('data-testid', 'result-score');

  const controls = document.createElement('div');
  controls.className = 'sdq-result__controls';

  const toggleLabel = document.createElement('label');
  const beginnerToggle = document.createElement('input');
  beginnerToggle.type = 'checkbox';
  beginnerToggle.className = 'sdq-result__toggle';
  beginnerToggle.setAttribute('data-testid', 'result-beginner-toggle');
  beginnerToggle.checked = beginnerMode;
  toggleLabel.append(beginnerToggle, document.createTextNode(` ${t('result.beginner')}`));
  controls.append(toggleLabel);

  header.append(badge, score, controls);

  const summary = document.createElement('p');
  summary.className = 'sdq-result__summary';
  summary.setAttribute('data-testid', 'result-summary');

  const nextStep = document.createElement('div');
  nextStep.className = 'sdq-result__next-step';
  nextStep.setAttribute('data-testid', 'result-next-step');

  const scaleBlock = document.createElement('section');
  scaleBlock.className = 'sdq-result__scale';
  scaleBlock.setAttribute('data-testid', 'result-scale');
  scaleBlock.hidden = true;

  const detailsToggle = document.createElement('button');
  detailsToggle.type = 'button';
  detailsToggle.className = 'sdq-result__details-toggle';
  detailsToggle.setAttribute('data-testid', 'result-details-toggle');
  detailsToggle.textContent = t('result.details');

  const details = document.createElement('div');
  details.className = 'sdq-result__details';
  details.setAttribute('data-testid', 'result-details');

  const sessionsBtn = document.createElement('button');
  sessionsBtn.type = 'button';
  sessionsBtn.className = 'sdq-result__sessions-btn';
  sessionsBtn.setAttribute('data-testid', 'result-open-sessions');
  sessionsBtn.textContent = t('result.openSessions');
  sessionsBtn.hidden = true;
  sessionsBtn.addEventListener('click', () => {
    void options.onOpenSessions?.();
  });

  card.append(header, summary, nextStep, scaleBlock, detailsToggle, details, sessionsBtn);
  panel.append(card);
  container.append(panel);

  const renderHeader = (): void => {
    badge.className = verdictBadgeClass(currentResult.verdict);
    badge.textContent = t(`verdict.${currentResult.verdict}`);
    const scoreValue = document.createElement('span');
    scoreValue.textContent = String(currentResult.score);
    const scoreLabel = document.createElement('span');
    scoreLabel.className = 'sdq-result__score-label';
    scoreLabel.textContent = '/ 100';
    score.replaceChildren(scoreValue, scoreLabel);
    summary.textContent = getCollapsedSummary(currentResult, beginnerMode);
    const nextStepLabel = document.createElement('span');
    nextStepLabel.className = 'sdq-result__next-step-label';
    nextStepLabel.textContent = t('result.nextStep');
    nextStep.replaceChildren(nextStepLabel, document.createTextNode(currentResult.nextStep));
    beginnerToggle.checked = beginnerMode;

    const narrative = currentResult.scaleNarrative?.trim() ?? '';
    if (narrative.length > 0) {
      scaleBlock.hidden = false;
      scaleBlock.replaceChildren();
      const scaleLabel = document.createElement('span');
      scaleLabel.className = 'sdq-result__scale-label';
      scaleLabel.textContent = t('result.scale');
      const scaleBody = document.createElement('p');
      scaleBody.className = 'sdq-result__scale-body';
      scaleBody.setAttribute('data-testid', 'result-scale-narrative');
      scaleBody.textContent = narrative;
      scaleBlock.append(scaleLabel, scaleBody);
    } else {
      scaleBlock.hidden = true;
      scaleBlock.replaceChildren();
    }
  };

  const renderDetails = (): void => {
    details.replaceChildren();

    const strengthsTitle = document.createElement('h3');
    strengthsTitle.className = 'sdq-result__section-title';
    strengthsTitle.textContent = t('result.strengths');

    const strengths = createFeedbackItems(currentResult.strengths, 'result-strengths');
    strengths.prepend(strengthsTitle);

    const criticalTitle = document.createElement('h3');
    criticalTitle.className = 'sdq-result__section-title';
    criticalTitle.textContent = t('result.critical');

    const criticalIssues = createFeedbackItems(
      currentResult.criticalIssues,
      'result-critical-issues',
    );
    criticalIssues.prepend(criticalTitle);

    const improvementsTitle = document.createElement('h3');
    improvementsTitle.className = 'sdq-result__section-title';
    improvementsTitle.textContent = t('result.improvements');

    const improvements = createFeedbackItems(currentResult.improvements, 'result-improvements');
    improvements.prepend(improvementsTitle);

    details.append(
      strengths,
      criticalIssues,
      improvements,
      createRequirementCoverage(currentResult.requirementCoverage),
      createDebateSection(currentResult),
    );
  };

  const syncDetailsVisibility = (): void => {
    details.classList.toggle('sdq-result__details--expanded', detailsExpanded);
    detailsToggle.textContent = detailsExpanded
      ? t('result.detailsHide')
      : t('result.details');
    sessionsBtn.hidden = !detailsExpanded || !options.onOpenSessions;
  };

  beginnerToggle.addEventListener('change', () => {
    beginnerMode = beginnerToggle.checked;
    renderHeader();
    options.onToggleBeginner(beginnerMode);
  });

  detailsToggle.addEventListener('click', () => {
    detailsExpanded = !detailsExpanded;
    syncDetailsVisibility();
  });

  renderHeader();
  renderDetails();
  syncDetailsVisibility();

  return {
    root: panel,
    render(nextResult: JudgeResult) {
      currentResult = nextResult;
      renderHeader();
      renderDetails();
    },
    setBeginnerMode(enabled: boolean) {
      beginnerMode = enabled;
      beginnerToggle.checked = enabled;
      renderHeader();
    },
    isDetailsExpanded() {
      return detailsExpanded;
    },
    attachSection(section: HTMLElement) {
      if (section.parentElement !== card) {
        card.insertBefore(section, detailsToggle);
      }
    },
  };
}
