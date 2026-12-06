import { t, tReplace } from '../i18n/t';
import type { ArchitectureGraph, JudgeInput, JudgeResult } from '@sdq/shared';
import { validateGraph } from '@sdq/shared';
import {
  retryLastJudging as defaultRetryLastJudging,
  JudgeApiError,
  submitForJudging as defaultSubmitForJudging,
} from '../judge/judge-api';
import { mountJudgingProgress } from '../judge/judging-progress';
import { playGameSound } from '../audio/game-sounds';

export const EMPTY_GRAPH_MESSAGE = 'Adicione pelo menos um componente';

export interface LocalSubmitResult {
  success: boolean;
  error?: string;
  graph?: ArchitectureGraph;
}

export interface SubmitPanelCallbacks {
  getGraph: () => ArchitectureGraph;
  buildJudgeInput: (graph: ArchitectureGraph) => JudgeInput;
  onJudgeSuccess: (result: JudgeResult) => void;
  onSubmitStart?: () => void;
  submitForJudging?: typeof defaultSubmitForJudging;
  retryLastJudging?: typeof defaultRetryLastJudging;
  /** v2 mission: titles of the goals still open; the button asks before sending, never blocks (MISSOES-V2 §2.5). */
  getOpenGoals?: () => string[];
}

export interface SubmitPanel {
  root: HTMLElement;
  submit(): Promise<LocalSubmitResult>;
  isJudging(): boolean;
}

export function validateLocalSubmit(graph: ArchitectureGraph): LocalSubmitResult {
  const validation = validateGraph(graph);

  if (validation.valid) {
    return { success: true, graph };
  }

  const emptyGraph = validation.errors.find((error) => error.code === 'EMPTY_GRAPH');
  if (emptyGraph) {
    return { success: false, error: t('submit.empty') };
  }

  return {
    success: false,
    error: t('submit.invalid'),
  };
}

function injectSubmitStyles(root: HTMLElement): void {
  if (document.getElementById('sdq-submit-styles')) {
    return;
  }

  const style = document.createElement('style');
  style.id = 'sdq-submit-styles';
  style.textContent = `
    .sdq-submit-bar {
      position: fixed;
      bottom: 16px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      z-index: 10;
    }
    .sdq-submit-bar__button {
      border: 1px solid var(--sdq-focus-ring);
      background: var(--sdq-accent-muted);
      color: var(--sdq-text);
      border-radius: var(--sdq-radius-sm);
      padding: 10px 20px;
      font: 600 14px system-ui, sans-serif;
      cursor: pointer;
    }
    .sdq-submit-bar__button:hover:not(:disabled) {
      background: rgba(106, 47, 201, 0.95);
    }
    .sdq-submit-bar__button:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
    .sdq-submit-confirm {
      position: fixed; inset: 0; z-index: 40; display: grid; place-items: center;
      padding: max(16px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom));
      background: var(--sdq-bg-overlay, rgba(6, 5, 9, 0.8));
    }
    .sdq-submit-confirm[hidden] { display: none; }
    .sdq-submit-confirm__card {
      width: min(440px, 100%); box-sizing: border-box; padding: 20px;
      background: var(--g-crypt); border: 1px solid var(--g-line-gold); border-radius: var(--g-r-panel);
      color: var(--g-bone); font: 15px/1.5 var(--g-font-body);
    }
    .sdq-submit-confirm__title { margin: 0 0 6px; font: 700 20px/1.2 var(--g-font-body); }
    .sdq-submit-confirm__text { margin: 0 0 16px; color: var(--g-ash); }
    .sdq-submit-confirm__actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
    .sdq-submit-confirm__actions button {
      flex: 1 1 auto; min-height: 44px; padding: 0 16px; cursor: pointer; border-radius: var(--g-r-ctl);
      font: 600 15px var(--g-font-body); border: 1px solid var(--g-line-iron); background: none; color: var(--g-bone);
    }
    .sdq-submit-confirm__actions button:hover { border-color: var(--g-ash); }
    .sdq-submit-confirm__actions .sdq-submit-confirm__send { background: var(--g-parchment); border-color: var(--g-parchment); color: var(--g-ink); }
    .sdq-submit-bar__error {
      max-width: 320px;
      text-align: center;
      color: var(--sdq-danger);
      background: rgba(127, 29, 29, 0.85);
      border: 1px solid rgba(248, 113, 113, 0.45);
      border-radius: var(--sdq-radius-sm);
      padding: 8px 12px;
      font: 13px var(--sdq-font);
    }
  `;
  root.append(style);
}

export function mountSubmitPanel(
  container: HTMLElement,
  callbacks: SubmitPanelCallbacks,
): SubmitPanel {
  injectSubmitStyles(document.head);

  const judgeSubmit = callbacks.submitForJudging ?? defaultSubmitForJudging;
  const judgeRetry = callbacks.retryLastJudging ?? defaultRetryLastJudging;
  const progress = mountJudgingProgress(container);

  const bar = document.createElement('div');
  bar.className = 'sdq-submit-bar';
  bar.setAttribute('data-testid', 'submit-bar');

  const errorEl = document.createElement('div');
  errorEl.className = 'sdq-submit-bar__error';
  errorEl.hidden = true;
  errorEl.setAttribute('data-testid', 'submit-error');

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sdq-submit-bar__button';
  button.setAttribute('data-testid', 'submit-button');
  button.textContent = t('submit.cta');

  bar.append(errorEl, button);
  container.append(bar);

  let judging = false;

  const showError = (message: string): void => {
    errorEl.textContent = message;
    errorEl.hidden = false;
  };

  const clearError = (): void => {
    errorEl.hidden = true;
    errorEl.textContent = '';
  };

  const setJudgingState = (active: boolean): void => {
    judging = active;
    button.disabled = active;
  };

  const runJudging = async (
    submitFn: (
      graph: ArchitectureGraph,
      onProgress: (step: Parameters<typeof defaultSubmitForJudging>[1]) => void,
    ) => Promise<JudgeResult>,
  ): Promise<LocalSubmitResult> => {
    const graph = callbacks.getGraph();
    const validation = validateLocalSubmit(graph);

    if (!validation.success || !validation.graph) {
      showError(validation.error ?? t('submit.empty'));
      return validation;
    }

    clearError();
    setJudgingState(true);
    playGameSound('submit');
    progress.show();
    progress.clearError();
    callbacks.onSubmitStart?.();

    try {
      const result = await submitFn(validation.graph, (step) => {
        progress.setStep(step);
      });

      progress.hide();
      setJudgingState(false);
      callbacks.onJudgeSuccess(result);
      return { success: true, graph: validation.graph };
    } catch (error) {
      if (error instanceof JudgeApiError && error.code === 'archived_problem') {
        progress.hide();
        setJudgingState(false);
        showError(error.message);
        return { success: false, error: error.message };
      }
      const message =
        error instanceof JudgeApiError
          ? error.message
          : 'Não foi possível julgar sua arquitetura. Tente novamente.';

      progress.showError(message, () => {
        progress.clearError();
        void runJudging((_graph, onProgress) => judgeRetry(onProgress));
      });
      setJudgingState(false);
      return { success: false, error: message };
    }
  };

  const submit = async (): Promise<LocalSubmitResult> =>
    runJudging((graph, onProgress) =>
      judgeSubmit(callbacks.buildJudgeInput(graph), onProgress),
    );

  const confirm = document.createElement('div');
  confirm.className = 'sdq-submit-confirm';
  confirm.setAttribute('data-testid', 'submit-goals-confirm');
  confirm.hidden = true;
  const confirmCard = document.createElement('div');
  confirmCard.className = 'sdq-submit-confirm__card';
  confirmCard.setAttribute('role', 'alertdialog');
  confirmCard.setAttribute('aria-modal', 'true');
  confirmCard.setAttribute('aria-labelledby', 'sdq-submit-confirm-title');
  confirmCard.setAttribute('aria-describedby', 'sdq-submit-confirm-text');
  const confirmTitle = document.createElement('h2');
  confirmTitle.id = 'sdq-submit-confirm-title';
  confirmTitle.className = 'sdq-submit-confirm__title';
  const confirmText = document.createElement('p');
  confirmText.id = 'sdq-submit-confirm-text';
  confirmText.className = 'sdq-submit-confirm__text';
  confirmText.setAttribute('data-testid', 'submit-goals-text');
  const confirmActions = document.createElement('div');
  confirmActions.className = 'sdq-submit-confirm__actions';
  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.setAttribute('data-testid', 'submit-goals-back');
  const sendBtn = document.createElement('button');
  sendBtn.type = 'button';
  sendBtn.className = 'sdq-submit-confirm__send';
  sendBtn.setAttribute('data-testid', 'submit-goals-send');
  confirmActions.append(backBtn, sendBtn);
  confirmCard.append(confirmTitle, confirmText, confirmActions);
  confirm.append(confirmCard);
  container.append(confirm);

  const closeConfirm = (): void => {
    if (confirm.hidden) return;
    confirm.hidden = true;
    button.focus({ preventScroll: true });
  };
  const askAboutGoals = (goals: string[]): void => {
    confirmTitle.textContent = t('goals.submit.title');
    confirmText.textContent =
      goals.length === 1
        ? tReplace('goals.submit.one', { goals: goals[0]! })
        : tReplace('goals.submit.many', { n: goals.length, goals: goals.join(', ') });
    backBtn.textContent = t('goals.submit.back');
    sendBtn.textContent = t('goals.submit.send');
    confirm.hidden = false;
    sendBtn.focus({ preventScroll: true });
  };
  backBtn.addEventListener('click', closeConfirm);
  sendBtn.addEventListener('click', () => {
    confirm.hidden = true;
    void submit();
  });
  confirm.addEventListener('click', (ev) => {
    if (ev.target === confirm) closeConfirm();
  });
  confirm.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      closeConfirm();
    } else if (ev.key === 'Tab') {
      const order = [backBtn, sendBtn];
      const i = order.indexOf(document.activeElement as HTMLButtonElement);
      ev.preventDefault();
      order[(i + (ev.shiftKey ? -1 : 1) + order.length) % order.length]!.focus();
    }
  });

  button.addEventListener('click', () => {
    const open = callbacks.getOpenGoals?.() ?? [];
    if (open.length > 0 && validateLocalSubmit(callbacks.getGraph()).success) {
      askAboutGoals(open);
      return;
    }
    void submit();
  });

  return {
    root: bar,
    submit,
    isJudging: () => judging,
  };
}
