import { t } from '../i18n/t';
import { getProblem, localizeProblem, type SuggestedRequirements } from '@sdq/shared';
import { getLocale } from '../i18n/locale';
import type { RequirementKind } from './requirements-panel';

export type SuggestionKind = RequirementKind;

export interface RequirementSuggestions {
  functional: string[];
  nonFunctional: string[];
}

export interface MountSuggestionCardsOptions {
  problemId: string;
  /** Chips to offer instead of the problem's suggestions (missions mix in out-of-scope decoys, F1). */
  suggestions?: RequirementSuggestions;
  onAdd: (text: string, kind: SuggestionKind) => void;
}

export interface SuggestionCards {
  root: HTMLElement;
}

export function getSuggestions(problemId: string): RequirementSuggestions {
  const problem = getProblem(problemId);
  if (!problem) {
    return { functional: [], nonFunctional: [] };
  }

  return cloneSuggestions(localizeProblem(problem, getLocale()).suggestedRequirements);
}

function cloneSuggestions(suggestions: SuggestedRequirements): RequirementSuggestions {
  return {
    functional: [...suggestions.functional],
    nonFunctional: [...suggestions.nonFunctional],
  };
}

function injectSuggestionStyles(root: HTMLElement): void {
  if (document.getElementById('sdq-suggestion-styles')) {
    return;
  }

  const style = document.createElement('style');
  style.id = 'sdq-suggestion-styles';
  style.textContent = `
    .sdq-suggestions {
      margin-bottom: 18px;
    }
    .sdq-suggestions__title {
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0;
      color: var(--sdq-text-muted);
      margin-bottom: 10px;
    }
    .sdq-suggestions__group {
      margin-bottom: 12px;
    }
    .sdq-suggestions__group-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--sdq-text-muted);
      margin-bottom: 8px;
    }
    .sdq-suggestions__cards {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .sdq-suggestions__card {
      border: 1px solid var(--g-line-rune);
      background: var(--g-stone);
      color: var(--g-bone);
      border-radius: var(--g-r-ctl);
      min-height: var(--g-touch);
      padding: 6px 12px;
      font: 400 15px/1.35 var(--g-font-body);
      cursor: pointer;
      text-align: left;
      max-width: 100%;
    }
    .sdq-suggestions__card:hover:not(:disabled) {
      background: var(--g-stone-hi);
      border-color: var(--g-arcane-hi);
    }
    .sdq-suggestions__card::before { content: "+ "; color: var(--g-arcane); font-weight: 700; }
    .sdq-suggestions__card--used,
    .sdq-suggestions__card:disabled {
      opacity: 0.45;
      cursor: default;
      border-color: var(--sdq-border);
      background: var(--sdq-bg-surface);
      color: var(--sdq-text-muted);
    }
  `;
  root.append(style);
}

function createSuggestionCard(
  text: string,
  kind: SuggestionKind,
  index: number,
  onAdd: MountSuggestionCardsOptions['onAdd'],
): HTMLButtonElement {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'sdq-suggestions__card';
  card.textContent = text;
  card.setAttribute('data-testid', `suggestion-card-${kind}-${index}`);
  card.setAttribute('data-suggestion-kind', kind);
  card.setAttribute('data-suggestion-text', text);

  card.addEventListener('click', () => {
    onAdd(text, kind);
    card.disabled = true;
    card.classList.add('sdq-suggestions__card--used');
  });

  return card;
}

function renderSuggestionGroup(
  container: HTMLElement,
  label: string,
  kind: SuggestionKind,
  items: string[],
  onAdd: MountSuggestionCardsOptions['onAdd'],
): void {
  const group = document.createElement('div');
  group.className = 'sdq-suggestions__group';
  group.setAttribute('data-testid', `suggestion-group-${kind}`);

  const groupLabel = document.createElement('div');
  groupLabel.className = 'sdq-suggestions__group-label';
  groupLabel.textContent = label;

  const cards = document.createElement('div');
  cards.className = 'sdq-suggestions__cards';
  cards.setAttribute('data-testid', `suggestion-cards-${kind}`);

  for (let index = 0; index < items.length; index += 1) {
    cards.append(createSuggestionCard(items[index], kind, index, onAdd));
  }

  group.append(groupLabel, cards);
  container.append(group);
}

export function mountSuggestionCards(
  container: HTMLElement,
  options: MountSuggestionCardsOptions,
): SuggestionCards {
  injectSuggestionStyles(document.head);

  const suggestions = options.suggestions ?? getSuggestions(options.problemId);
  const root = document.createElement('section');
  root.className = 'sdq-suggestions';
  root.setAttribute('data-testid', 'requirement-suggestions');

  const title = document.createElement('div');
  title.className = 'sdq-suggestions__title';
  title.textContent = t('sugg.title');

  root.append(title);
  renderSuggestionGroup(root, t('sugg.functional'), 'functional', suggestions.functional, options.onAdd);
  renderSuggestionGroup(
    root,
    t('sugg.nonFunctional'),
    'nonFunctional',
    suggestions.nonFunctional,
    options.onAdd,
  );

  const columns = container.querySelector('.sdq-requirements__columns');
  if (columns) {
    container.insertBefore(root, columns);
  } else {
    container.append(root);
  }

  return { root };
}
