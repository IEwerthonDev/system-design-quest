import { t, tReplace } from '../i18n/t';
export const MIN_REQUIREMENT_LENGTH = 10;

export const SHORT_REQUIREMENT_MESSAGE = `Digite pelo menos ${MIN_REQUIREMENT_LENGTH} caracteres`;

const shortRequirementMessage = (): string => tReplace('req.short', { n: MIN_REQUIREMENT_LENGTH });

export const EMPTY_REQUIREMENTS_WARNING =
  'Falta requisito em uma das listas. O que você promete aqui vira meta no canvas e vale 25 % da nota; sem promessa, essa parte fica zerada.';


export type RequirementKind = 'functional' | 'nonFunctional';

export interface RequirementsState {
  functional: string[];
  nonFunctional: string[];
}

export interface RequirementsPanelCallbacks {
  onAdvance: (requirements: RequirementsState) => void;
  onChange?: (requirements: RequirementsState) => void;
}

export interface RequirementsPanel {
  root: HTMLElement;
  getRequirements(): RequirementsState;
  setRequirements(state: RequirementsState): void;
  addRequirement(kind: RequirementKind, text: string): boolean;
}

export function validateRequirementText(text: string): { valid: boolean; error?: string } {
  const trimmed = text.trim();
  if (trimmed.length < MIN_REQUIREMENT_LENGTH) {
    return { valid: false, error: shortRequirementMessage() };
  }
  return { valid: true };
}

export function shouldWarnEmptyRequirements(state: RequirementsState): boolean {
  return state.functional.length === 0 || state.nonFunctional.length === 0;
}

function cloneRequirements(state: RequirementsState): RequirementsState {
  return {
    functional: [...state.functional],
    nonFunctional: [...state.nonFunctional],
  };
}

function injectRequirementsStyles(root: HTMLElement): void {
  if (document.getElementById('sdq-requirements-styles')) {
    return;
  }

  const style = document.createElement('style');
  style.id = 'sdq-requirements-styles';
  style.textContent = `
    .sdq-requirements {
      position: fixed;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: var(--sdq-bg-overlay);
      z-index: 15;
      overflow-y: auto;
    }
    .sdq-requirements__card {
      width: min(720px, 100%);
      background: var(--sdq-bg-elevated);
      border: 1px solid var(--sdq-border);
      border-radius: var(--sdq-radius-lg);
      padding: 24px 26px 28px;
      color: var(--sdq-text);
      font-family: var(--sdq-font);
    }
    .sdq-requirements__title {
      font-size: 24px;
      font-weight: 700;
      margin: 0 0 8px;
    }
    .sdq-requirements__subtitle {
      font-size: 14px;
      line-height: 1.5;
      color: var(--sdq-text-muted);
      margin: 0 0 20px;
    }
    .sdq-requirements__columns {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 18px;
      margin-bottom: 18px;
    }
    .sdq-requirements__section-title {
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0;
      color: var(--sdq-text-muted);
      margin-bottom: 10px;
    }
    .sdq-requirements__list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-bottom: 12px;
      min-height: 40px;
    }
    .sdq-requirements__item {
      display: flex;
      gap: 8px;
      align-items: flex-start;
      background: var(--sdq-bg-surface);
      border: 1px solid var(--sdq-border);
      border-radius: var(--sdq-radius-sm);
      padding: 8px 10px;
    }
    .sdq-requirements__item-text {
      flex: 1;
      font-size: 13px;
      line-height: 1.45;
      color: var(--sdq-text);
      border: none;
      background: transparent;
      resize: vertical;
      min-height: 36px;
      font-family: inherit;
    }
    .sdq-requirements__item-text:focus {
      outline: 1px solid var(--sdq-focus-ring);
      border-radius: 4px;
    }
    .sdq-requirements__remove {
      border: none;
      background: transparent;
      color: var(--sdq-danger);
      cursor: pointer;
      font-size: 18px;
      line-height: 1;
      padding: 2px 4px;
    }
    .sdq-requirements__add-row {
      display: flex;
      gap: 8px;
    }
    .sdq-requirements__input {
      flex: 1;
      border: 1px solid var(--g-line-rune);
      background: var(--g-stone);
      color: var(--g-bone);
      border-radius: var(--g-r-ctl);
      min-height: var(--g-touch);
      padding: 8px 10px;
      font: 15px var(--g-font-body);
    }
    .sdq-requirements__add {
      border: 1px solid var(--g-line-rune);
      background: var(--g-stone);
      color: var(--g-bone);
      border-radius: var(--g-r-ctl);
      min-height: var(--g-touch);
      padding: 0 14px;
      font: 700 15px var(--g-font-body);
      cursor: pointer;
      white-space: nowrap;
    }
    .sdq-requirements__field-error {
      font-size: 12px;
      color: var(--sdq-danger);
      margin-top: 6px;
    }
    .sdq-requirements__warning {
      font-size: 13px;
      color: var(--g-bone);
      background: var(--g-stone);
      border: 1px solid var(--g-warn);
      border-radius: var(--sdq-radius-sm);
      padding: 10px 12px;
      margin-bottom: 16px;
    }
    .sdq-requirements__advance {
      width: 100%;
      min-height: 52px;
      border: 1px solid var(--g-parchment);
      background: var(--g-parchment);
      color: var(--g-ink);
      border-radius: var(--g-r-ctl);
      padding: 0 16px;
      font: 700 17px var(--g-font-body);
      cursor: pointer;
    }
    .sdq-requirements__advance:hover {
      background: var(--g-parchment-hi);
    }
  `;
  root.append(style);
}

interface RequirementSection {
  kind: RequirementKind;
  list: HTMLElement;
  input: HTMLInputElement;
  error: HTMLElement;
  addButton: HTMLButtonElement;
}

export function mountRequirementsPanel(
  container: HTMLElement,
  callbacks: RequirementsPanelCallbacks,
  initialState: RequirementsState = { functional: [], nonFunctional: [] },
): RequirementsPanel {
  injectRequirementsStyles(document.head);

  const state = cloneRequirements(initialState);

  const panel = document.createElement('aside');
  panel.className = 'sdq-requirements';
  panel.setAttribute('data-testid', 'requirements-panel');

  const card = document.createElement('div');
  card.className = 'sdq-requirements__card';

  const title = document.createElement('h1');
  title.className = 'sdq-requirements__title';
  title.textContent = t('req.title');

  const subtitle = document.createElement('p');
  subtitle.className = 'sdq-requirements__subtitle';
  subtitle.textContent = t('req.subtitle');

  const warning = document.createElement('div');
  warning.className = 'sdq-requirements__warning';
  warning.hidden = true;
  warning.setAttribute('data-testid', 'requirements-warning');
  warning.setAttribute('role', 'alert');
  warning.textContent = t('req.emptyWarning');

  const columns = document.createElement('div');
  columns.className = 'sdq-requirements__columns';

  const advanceButton = document.createElement('button');
  advanceButton.type = 'button';
  advanceButton.className = 'sdq-requirements__advance';
  advanceButton.setAttribute('data-testid', 'requirements-advance');
  advanceButton.textContent = t('req.advance');

  card.append(title, subtitle, columns, warning, advanceButton);
  panel.append(card);
  container.append(panel);

  let confirmEmptyPending = false;

  const resetEmptyConfirmation = (): void => {
    confirmEmptyPending = false;
    warning.hidden = true;
    advanceButton.textContent = t('req.advance');
  };

  const notifyChange = (): void => {
    if (confirmEmptyPending && !shouldWarnEmptyRequirements(state)) {
      resetEmptyConfirmation();
    }
    callbacks.onChange?.(cloneRequirements(state));
  };

  const getTargetList = (kind: RequirementKind): string[] =>
    kind === 'functional' ? state.functional : state.nonFunctional;

  const renderList = (section: RequirementSection): void => {
    section.list.replaceChildren();
    const items = getTargetList(section.kind);

    for (let index = 0; index < items.length; index += 1) {
      const item = document.createElement('div');
      item.className = 'sdq-requirements__item';
      item.setAttribute('data-testid', `requirements-item-${section.kind}-${index}`);

      const text = document.createElement('textarea');
      text.className = 'sdq-requirements__item-text';
      text.value = items[index];
      text.rows = 2;
      text.setAttribute('data-testid', `requirements-edit-${section.kind}-${index}`);

      const removeButton = document.createElement('button');
      removeButton.type = 'button';
      removeButton.className = 'sdq-requirements__remove';
      removeButton.setAttribute('aria-label', t('req.remove'));
      removeButton.setAttribute('data-testid', `requirements-remove-${section.kind}-${index}`);
      removeButton.textContent = '×';

      text.addEventListener('change', () => {
        const validation = validateRequirementText(text.value);
        if (!validation.valid) {
          text.value = items[index];
          section.error.textContent = validation.error ?? shortRequirementMessage();
          section.error.hidden = false;
          return;
        }
        section.error.hidden = true;
        items[index] = text.value.trim();
        notifyChange();
      });

      removeButton.addEventListener('click', () => {
        items.splice(index, 1);
        renderList(section);
        notifyChange();
      });

      item.append(text, removeButton);
      section.list.append(item);
    }
  };

  const createSection = (kind: RequirementKind, label: string): RequirementSection => {
    const sectionRoot = document.createElement('section');
    sectionRoot.setAttribute('data-testid', `requirements-section-${kind}`);

    const sectionTitle = document.createElement('div');
    sectionTitle.className = 'sdq-requirements__section-title';
    sectionTitle.textContent = label;

    const list = document.createElement('div');
    list.className = 'sdq-requirements__list';
    list.setAttribute('data-testid', `requirements-list-${kind}`);

    const addRow = document.createElement('div');
    addRow.className = 'sdq-requirements__add-row';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'sdq-requirements__input';
    input.setAttribute('data-testid', `requirements-input-${kind}`);
    input.placeholder = t('req.placeholder');

    const addButton = document.createElement('button');
    addButton.type = 'button';
    addButton.className = 'sdq-requirements__add';
    addButton.setAttribute('data-testid', `requirements-add-${kind}`);
    addButton.textContent = t('req.add');

    const error = document.createElement('div');
    error.className = 'sdq-requirements__field-error';
    error.hidden = true;
    error.setAttribute('data-testid', `requirements-error-${kind}`);

    addRow.append(input, addButton);
    sectionRoot.append(sectionTitle, list, addRow, error);
    columns.append(sectionRoot);

    const section: RequirementSection = { kind, list, input, error, addButton };

    const addRequirement = (): void => {
      const validation = validateRequirementText(input.value);
      if (!validation.valid) {
        error.textContent = validation.error ?? shortRequirementMessage();
        error.hidden = false;
        return;
      }

      error.hidden = true;
      getTargetList(kind).push(input.value.trim());
      input.value = '';
      renderList(section);
      notifyChange();
    };

    addButton.addEventListener('click', addRequirement);
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        addRequirement();
      }
    });

    renderList(section);
    return section;
  };

  const functionalSection = createSection('functional', t('req.functional'));
  const nonFunctionalSection = createSection('nonFunctional', t('req.nonFunctional'));

  advanceButton.addEventListener('click', () => {
    if (shouldWarnEmptyRequirements(state) && !confirmEmptyPending) {
      confirmEmptyPending = true;
      warning.hidden = false;
      advanceButton.textContent = t('req.advanceAnyway');
      return;
    }
    resetEmptyConfirmation();
    callbacks.onAdvance(cloneRequirements(state));
  });

  const setRequirements = (next: RequirementsState): void => {
    state.functional = [...next.functional];
    state.nonFunctional = [...next.nonFunctional];
    resetEmptyConfirmation();
    renderList(functionalSection);
    renderList(nonFunctionalSection);
  };

  const addRequirement = (kind: RequirementKind, text: string): boolean => {
    const validation = validateRequirementText(text);
    const section = kind === 'functional' ? functionalSection : nonFunctionalSection;
    if (!validation.valid) {
      section.error.textContent = validation.error ?? shortRequirementMessage();
      section.error.hidden = false;
      return false;
    }

    section.error.hidden = true;
    getTargetList(kind).push(text.trim());
    renderList(section);
    notifyChange();
    return true;
  };

  return {
    root: panel,
    getRequirements: () => cloneRequirements(state),
    setRequirements,
    addRequirement,
  };
}
