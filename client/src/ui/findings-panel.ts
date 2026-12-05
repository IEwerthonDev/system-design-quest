import type { ArchitectureFinding } from '@sdq/shared';
import { getLocale } from '../i18n/locale';
import { t } from '../i18n/t';

export interface FindingsPanel {
  root: HTMLElement;
  sync(findings: ArchitectureFinding[]): void;
  setVisible(visible: boolean): void;
  destroy(): void;
}

function injectStyles(): void {
  if (document.getElementById('sdq-findings-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-findings-styles';
  style.textContent = `
    .sdq-findings {
      position: absolute;
      right: 12px;
      top: 72px;
      z-index: 22;
      width: min(320px, calc(100vw - 24px));
      max-height: min(40vh, 360px);
      overflow: auto;
      background: var(--sdq-bg-elevated);
      border: 1px solid var(--sdq-border);
      border-radius: 12px;
      padding: 10px 12px;
      box-shadow: var(--sdq-shadow);
      font-family: var(--g-font-body);
      font-size: 15px;
      color: var(--sdq-text);
    }
    .sdq-findings[hidden] { display: none !important; }
    .sdq-findings--inline {
      position: static;
      width: auto;
      max-height: none;
      margin: 12px 0;
      box-shadow: none;
    }
    .sdq-findings__title {
      font-weight: 700;
      margin: 0 0 8px;
      letter-spacing: 0;
      font-size: 12px;
      color: var(--sdq-text-subtle);
    }
    .sdq-findings__item {
      margin: 0;
      padding: 10px 0;
      border-bottom: 1px solid var(--g-line-iron);
      line-height: 1.4;
      list-style: none;
    }
    .sdq-findings__code {
      display: inline-block;
      font: 600 12px var(--g-font-mono);
      color: var(--g-dust);
      margin-right: 8px;
    }
    .sdq-findings__item[data-severity="blocker"] .sdq-findings__code { color: var(--g-hot); }
    .sdq-findings__item[data-severity="major"] .sdq-findings__code { color: var(--g-warn); }
  `;
  document.head.append(style);
}

export function mountFindingsPanel(container: HTMLElement): FindingsPanel {
  injectStyles();
  const root = document.createElement('aside');
  root.className = 'sdq-findings';
  root.setAttribute('data-testid', 'findings-panel');
  root.hidden = true;

  const title = document.createElement('h2');
  title.className = 'sdq-findings__title';
  title.textContent = t('findings.title');

  const list = document.createElement('div');
  list.setAttribute('data-testid', 'findings-list');

  root.append(title, list);
  container.append(root);

  let visible = false;
  let hasFindings = false;
  const applyVisibility = (): void => {
    root.hidden = !visible || !hasFindings;
  };

  return {
    root,
    setVisible(next) {
      visible = next;
      applyVisibility();
    },
    sync(findings) {
      title.textContent = t('findings.title');
      const locale = getLocale();
      list.replaceChildren();
      hasFindings = findings.length > 0;
      applyVisibility();
      for (const f of findings) {
        const item = document.createElement('p');
        item.className = 'sdq-findings__item';
        item.dataset.severity = f.severity;
        item.setAttribute('data-testid', `finding-${f.code}`);
        const code = document.createElement('span');
        code.className = 'sdq-findings__code';
        code.textContent = f.code;
        item.append(code, document.createTextNode(locale === 'en' ? f.reasonEn : f.reasonPt));
        list.append(item);
      }
    },
    destroy() {
      root.remove();
    },
  };
}
