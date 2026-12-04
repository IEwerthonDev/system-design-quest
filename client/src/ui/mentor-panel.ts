import type { ArchitectureFinding, MentorAction, MentorResult } from '@sdq/shared';
import { MENTOR_ACTIONS } from '@sdq/shared';
import { getLocale, LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { t } from '../i18n/t';
import { askMentor } from '../mentor/mentor-api';
import { createKeyVault, type KeyVault } from '../mentor/byok/key-vault';
import { askOwnModel } from '../mentor/byok/own-model-mentor';
import { PROVIDERS, validateConfig, type ByokConfig, type ProviderId } from '../mentor/byok/providers';
import { getGraph } from '../session/session-store';

export interface MentorPanel {
  root: HTMLElement;
  fab: HTMLButtonElement;
  backdrop: HTMLElement;
  open(): void;
  close(): void;
  isOpen(): boolean;
  setVisible(visible: boolean): void;
  destroy(): void;
}

export interface MountMentorPanelOptions {
  getFindings(): ArchitectureFinding[];
  askMentorFn?: typeof askMentor;
  onOpen?: () => void;
  vault?: KeyVault;
  getProblemBrief?: () => string | undefined;
  fetchFn?: typeof fetch;
}

const ACTION_KEYS: Record<MentorAction, string> = {
  evaluate: 'mentor.evaluate',
  hint: 'mentor.hint',
  bottlenecks: 'mentor.bottlenecks',
  improve: 'mentor.improve',
  missing: 'mentor.missing',
};

function injectStyles(): void {
  if (document.getElementById('sdq-mentor-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-mentor-styles';
  style.textContent = `
    .sdq-mentor-backdrop {
      display: none;
      position: fixed;
      inset: 0;
      z-index: 21;
      background: rgba(6, 5, 9, 0.45);
    }
    .sdq-mentor-backdrop.is-open {
      display: block;
    }
    .sdq-mentor-fab {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      position: fixed;
      right: var(--sdq-fab-stack-inset, 12px);
      bottom: calc(
        var(--sdq-fab-stack-base, calc(16px + env(safe-area-inset-bottom, 0px))) +
          1 * (var(--sdq-fab-stack-size, 44px) + var(--sdq-fab-stack-gap, 8px))
      );
      z-index: 19;
      min-height: var(--sdq-fab-stack-size, 44px);
      min-width: var(--sdq-fab-stack-size, 44px);
      padding: 10px 14px;
      border-radius: var(--sdq-radius, 10px);
      border: 1px solid var(--sdq-accent-border, rgba(167, 127, 240,0.35));
      background: var(--sdq-bg-elevated, #0f0c15);
      color: var(--sdq-accent, #a77ff0);
      font: 600 12px var(--sdq-font);
      letter-spacing: 0.06em;
      cursor: pointer;
      touch-action: manipulation;
      box-shadow: var(--sdq-shadow);
    }
    .sdq-mentor-fab[hidden] { display: none !important; }
    .sdq-mentor {
      position: absolute;
      right: var(--sdq-fab-stack-inset, 12px);
      bottom: calc(72px + env(safe-area-inset-bottom, 0px));
      z-index: 22;
      width: min(360px, calc(100vw - 24px));
      max-height: min(55vh, 480px);
      overflow: auto;
      overscroll-behavior: contain;
      background: var(--sdq-bg-elevated);
      border: 1px solid var(--sdq-border);
      border-radius: 12px;
      padding: 10px 12px;
      box-shadow: var(--sdq-shadow);
      font-family: var(--sdq-font-sans, var(--sdq-font-mono));
      font-size: 12px;
      color: var(--sdq-text);
    }
    .sdq-mentor[hidden] { display: none !important; }
    .sdq-mentor--collapsed {
      visibility: hidden;
      pointer-events: none;
      transform: translateY(8px);
    }
    .sdq-mentor__header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 8px;
    }
    .sdq-mentor__title {
      font-weight: 700;
      margin: 0;
      font-size: 11px;
      letter-spacing: 0;
      color: var(--sdq-text-subtle);
    }
    .sdq-mentor__collapse {
      border: 1px solid var(--sdq-border);
      background: var(--sdq-bg);
      color: var(--sdq-text);
      border-radius: 6px;
      min-width: 44px;
      min-height: 44px;
      cursor: pointer;
      touch-action: manipulation;
      font: inherit;
    }
    @media (prefers-reduced-motion: reduce) {
      .sdq-mentor-backdrop { backdrop-filter: none; }
      .sdq-mentor--collapsed { transform: none; }
    }
    .sdq-mentor__actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 8px;
    }
    .sdq-mentor__btn {
      background: var(--sdq-accent-muted);
      color: var(--sdq-accent);
      border: 1px solid var(--sdq-accent-border);
      border-radius: var(--sdq-radius-sm);
      padding: 6px 10px;
      font: inherit;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }
    .sdq-mentor__btn:disabled {
      opacity: 0.5;
      cursor: wait;
    }
    .sdq-mentor__result {
      white-space: pre-wrap;
      line-height: 1.4;
      max-height: 220px;
      overflow: auto;
      overscroll-behavior: contain;
      margin: 0;
      padding: 8px;
      border-radius: 8px;
      background: var(--sdq-bg);
      border: 1px solid var(--sdq-border);
    }
    .sdq-mentor__ask {
      display: grid;
      gap: 6px;
      margin: 10px 0;
    }
    .sdq-mentor__ask textarea,
    .sdq-mentor__own input,
    .sdq-mentor__own select {
      width: 100%;
      background: var(--sdq-bg);
      color: var(--sdq-text);
      border: 1px solid var(--sdq-border-strong);
      border-radius: var(--sdq-radius-sm);
      padding: 8px;
      font: 400 13px/1.4 var(--sdq-font);
    }
    .sdq-mentor__ask textarea { min-height: 64px; resize: vertical; }
    .sdq-mentor__own {
      margin: 10px 0;
      border-top: 1px solid var(--sdq-border);
      padding-top: 10px;
    }
    .sdq-mentor__own summary {
      cursor: pointer;
      font: 600 13px var(--sdq-font);
      color: var(--sdq-text);
    }
    .sdq-mentor__own-form { display: grid; gap: 8px; margin-top: 10px; }
    .sdq-mentor__own-form label { display: grid; gap: 4px; font: 500 12px var(--sdq-font); color: var(--sdq-text-muted); }
    .sdq-mentor__own-form .sdq-mentor__check { display: flex; gap: 8px; align-items: center; }
    .sdq-mentor__own-form .sdq-mentor__check input { width: auto; }
    .sdq-mentor__own-note, .sdq-mentor__status { font: 400 12px/1.45 var(--sdq-font); color: var(--sdq-text-subtle); margin: 6px 0 0; }
    .sdq-mentor__status[data-active='true'] { color: var(--sdq-success); }
    .sdq-mentor__own-row { display: flex; gap: 8px; }
    .sdq-mentor__result-title {
      font-weight: 700;
      margin: 0 0 6px;
      color: var(--sdq-accent);
    }
  `;
  document.head.append(style);
}

export function mountMentorPanel(
  container: HTMLElement,
  options: MountMentorPanelOptions,
): MentorPanel {
  injectStyles();
  const serverAsk = options.askMentorFn ?? askMentor;
  const vault = options.vault ?? createKeyVault();
  let ownConfig: ByokConfig | null = null;

  const backdrop = document.createElement('div');
  backdrop.className = 'sdq-mentor-backdrop';
  backdrop.setAttribute('data-testid', 'mentor-backdrop');

  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'sdq-mentor-fab';
  fab.setAttribute('data-testid', 'mentor-fab');

  const root = document.createElement('aside');
  root.className = 'sdq-mentor sdq-mentor--collapsed';
  root.setAttribute('data-testid', 'mentor-panel');

  const header = document.createElement('div');
  header.className = 'sdq-mentor__header';

  const title = document.createElement('h2');
  title.className = 'sdq-mentor__title';

  const collapseBtn = document.createElement('button');
  collapseBtn.type = 'button';
  collapseBtn.className = 'sdq-mentor__collapse';
  collapseBtn.setAttribute('data-testid', 'mentor-collapse');
  collapseBtn.textContent = '«';

  header.append(title, collapseBtn);

  const actions = document.createElement('div');
  actions.className = 'sdq-mentor__actions';

  const resultTitle = document.createElement('p');
  resultTitle.className = 'sdq-mentor__result-title';
  resultTitle.setAttribute('data-testid', 'mentor-result-title');
  resultTitle.hidden = true;

  const resultBody = document.createElement('pre');
  resultBody.className = 'sdq-mentor__result';
  resultBody.setAttribute('data-testid', 'mentor-result-body');
  resultBody.hidden = true;

  let busy = false;
  const buttons: HTMLButtonElement[] = [];

  const setBusy = (value: boolean): void => {
    busy = value;
    for (const btn of buttons) {
      btn.disabled = value;
    }
  };

  const showResult = (result: MentorResult): void => {
    resultTitle.hidden = false;
    resultBody.hidden = false;
    resultTitle.textContent = result.title;
    resultBody.textContent = result.body;
  };

  for (const action of MENTOR_ACTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sdq-mentor__btn';
    btn.setAttribute('data-testid', `mentor-action-${action}`);
    btn.addEventListener('click', () => {
      if (busy) return;
      setBusy(true);
      void run({
        action,
        graph: getGraph(),
        findings: options.getFindings(),
        locale: getLocale(),
        problemBrief: options.getProblemBrief?.(),
      })
        .then(showResult)
        .catch((err: unknown) => {
          resultTitle.hidden = false;
          resultBody.hidden = false;
          resultTitle.textContent = t('mentor.error');
          resultBody.textContent = err instanceof Error ? err.message : String(err);
        })
        .finally(() => setBusy(false));
    });
    buttons.push(btn);
    actions.append(btn);
  }

  const askBox = document.createElement('div');
  askBox.className = 'sdq-mentor__ask';
  const question = document.createElement('textarea');
  question.setAttribute('data-testid', 'mentor-question');
  question.maxLength = 1_000;
  const askBtn = document.createElement('button');
  askBtn.type = 'button';
  askBtn.className = 'sdq-mentor__btn';
  askBtn.setAttribute('data-testid', 'mentor-ask');
  askBox.append(question, askBtn);
  buttons.push(askBtn);

  const own = document.createElement('details');
  own.className = 'sdq-mentor__own';
  own.setAttribute('data-testid', 'mentor-own');
  const ownSummary = document.createElement('summary');
  const ownNote = document.createElement('p');
  ownNote.className = 'sdq-mentor__own-note';
  const form = document.createElement('form');
  form.className = 'sdq-mentor__own-form';
  form.autocomplete = 'off';

  const field = (control: HTMLElement): { wrap: HTMLLabelElement; caption: HTMLSpanElement } => {
    const wrap = document.createElement('label');
    const caption = document.createElement('span');
    wrap.append(caption, control);
    return { wrap, caption };
  };
  const providerSelect = document.createElement('select');
  providerSelect.setAttribute('data-testid', 'mentor-own-provider');
  for (const p of PROVIDERS) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.label;
    providerSelect.append(opt);
  }
  const modelInput = document.createElement('input');
  modelInput.setAttribute('data-testid', 'mentor-own-model');
  modelInput.spellcheck = false;
  const baseInput = document.createElement('input');
  baseInput.type = 'url';
  baseInput.setAttribute('data-testid', 'mentor-own-base');
  baseInput.placeholder = 'https://openrouter.ai/api/v1';
  const keyInput = document.createElement('input');
  keyInput.type = 'password';
  keyInput.autocomplete = 'off';
  keyInput.spellcheck = false;
  keyInput.setAttribute('data-testid', 'mentor-own-key');
  const remember = document.createElement('input');
  remember.type = 'checkbox';
  const rememberWrap = document.createElement('label');
  rememberWrap.className = 'sdq-mentor__check';
  const rememberText = document.createElement('span');
  rememberWrap.append(remember, rememberText);

  const providerField = field(providerSelect);
  const modelField = field(modelInput);
  const baseField = field(baseInput);
  const keyField = field(keyInput);

  const saveBtn = document.createElement('button');
  saveBtn.type = 'submit';
  saveBtn.className = 'sdq-mentor__btn';
  saveBtn.setAttribute('data-testid', 'mentor-own-save');
  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'sdq-btn';
  removeBtn.setAttribute('data-testid', 'mentor-own-remove');
  const row = document.createElement('div');
  row.className = 'sdq-mentor__own-row';
  row.append(saveBtn, removeBtn);
  const status = document.createElement('p');
  status.className = 'sdq-mentor__status';
  status.setAttribute('data-testid', 'mentor-own-status');
  status.setAttribute('role', 'status');

  form.append(providerField.wrap, modelField.wrap, baseField.wrap, keyField.wrap, rememberWrap, row);
  own.append(ownSummary, ownNote, form, status);

  const providerMeta = () => PROVIDERS.find((p) => p.id === providerSelect.value) ?? PROVIDERS[0]!;
  const syncProviderFields = (): void => {
    const meta = providerMeta();
    baseField.wrap.hidden = !meta.needsBaseUrl;
    modelInput.placeholder = meta.modelHint;
    keyInput.placeholder = meta.keyHint;
  };
  providerSelect.addEventListener('change', () => {
    const meta = providerMeta();
    if (!modelInput.value || PROVIDERS.some((p) => p.defaultModel === modelInput.value)) modelInput.value = meta.defaultModel;
    syncProviderFields();
  });

  const renderStatus = (message?: string): void => {
    status.dataset.active = ownConfig ? 'true' : 'false';
    status.textContent = message ?? (ownConfig ? `${t('mentor.own.active')}: ${providerMeta().label} · ${ownConfig.model}` : t('mentor.own.inactive'));
    removeBtn.hidden = !ownConfig;
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const config: ByokConfig = {
      provider: providerSelect.value as ProviderId,
      model: modelInput.value.trim(),
      apiKey: keyInput.value.trim() || ownConfig?.apiKey || '',
      baseUrl: providerMeta().needsBaseUrl ? baseInput.value.trim() : undefined,
    };
    const problem = validateConfig(config);
    if (problem) {
      renderStatus(t(`mentor.own.${problem}` as Parameters<typeof t>[0]));
      return;
    }
    void vault.save(config, remember.checked).then(() => {
      ownConfig = config;
      keyInput.value = '';
      renderStatus();
    });
  });
  removeBtn.addEventListener('click', () => {
    void vault.clear().then(() => {
      ownConfig = null;
      keyInput.value = '';
      renderStatus();
    });
  });

  void vault.load().then((config) => {
    ownConfig = config;
    if (config) {
      providerSelect.value = config.provider;
      modelInput.value = config.model;
      baseInput.value = config.baseUrl ?? '';
      remember.checked = vault.isRemembered();
    } else {
      modelInput.value = providerMeta().defaultModel;
    }
    syncProviderFields();
    renderStatus();
  });

  function run(input: Parameters<typeof serverAsk>[0]): Promise<MentorResult> {
    if (ownConfig) {
      return askOwnModel(input, ownConfig, t('mentor.title'), options.fetchFn ?? fetch);
    }
    return serverAsk(input);
  }

  askBtn.addEventListener('click', () => {
    if (busy || !question.value.trim()) return;
    if (!ownConfig) {
      own.open = true;
      renderStatus(t('mentor.ask.needsOwn'));
      return;
    }
    setBusy(true);
    void run({
      action: 'evaluate',
      graph: getGraph(),
      findings: options.getFindings(),
      locale: getLocale(),
      question: question.value,
      problemBrief: options.getProblemBrief?.(),
    })
      .then(showResult)
      .catch((err: unknown) => {
        resultTitle.hidden = false;
        resultBody.hidden = false;
        resultTitle.textContent = t('mentor.error');
        resultBody.textContent = err instanceof Error ? err.message : String(err);
      })
      .finally(() => setBusy(false));
  });

  root.append(header, actions, askBox, resultTitle, resultBody, own);

  const applyOpen = (open: boolean): void => {
    root.classList.toggle('sdq-mentor--collapsed', !open);
    backdrop.classList.toggle('is-open', open);
    fab.hidden = open;
    collapseBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  };

  const open = (): void => {
    if (!root.classList.contains('sdq-mentor--collapsed') && !root.hidden) {
      return;
    }
    options.onOpen?.();
    applyOpen(true);
  };

  const close = (): void => {
    applyOpen(false);
  };

  fab.addEventListener('click', open);
  collapseBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);

  const refreshChrome = (): void => {
    title.textContent = t('mentor.title');
    fab.textContent = t('mentor.fab');
    fab.setAttribute('aria-label', t('mentor.fab'));
    collapseBtn.setAttribute('aria-label', t('mentor.collapse'));
    collapseBtn.title = t('mentor.collapse');
    for (let i = 0; i < MENTOR_ACTIONS.length; i++) {
      const action = MENTOR_ACTIONS[i]!;
      buttons[i]!.textContent = t(ACTION_KEYS[action] as Parameters<typeof t>[0]);
    }
    question.placeholder = t('mentor.ask.placeholder');
    askBtn.textContent = t('mentor.ask.send');
    ownSummary.textContent = t('mentor.own.title');
    ownNote.textContent = t('mentor.own.note');
    providerField.caption.textContent = t('mentor.own.provider');
    modelField.caption.textContent = t('mentor.own.model');
    baseField.caption.textContent = t('mentor.own.baseUrl');
    keyField.caption.textContent = t('mentor.own.key');
    rememberText.textContent = t('mentor.own.remember');
    saveBtn.textContent = t('mentor.own.save');
    removeBtn.textContent = t('mentor.own.remove');
    renderStatus();
  };
  refreshChrome();

  const onLocaleChange = (): void => {
    refreshChrome();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
  }

  container.append(backdrop, fab, root);

  return {
    root,
    fab,
    backdrop,
    open,
    close,
    isOpen: () => !root.classList.contains('sdq-mentor--collapsed') && !root.hidden,
    setVisible(visible: boolean) {
      root.hidden = !visible;
      fab.hidden = !visible || !root.classList.contains('sdq-mentor--collapsed');
      backdrop.hidden = !visible;
      if (!visible) {
        close();
        fab.hidden = true;
      }
    },
    destroy() {
      if (typeof window !== 'undefined') {
        window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
      }
      backdrop.remove();
      fab.remove();
      root.remove();
    },
  };
}
