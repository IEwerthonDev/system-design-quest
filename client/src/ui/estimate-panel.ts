import { estimateWithinTolerance, type Locale, type Mission } from '@sdq/shared';
import { getLocale } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';

export interface EstimateOutcome {
  skipped: boolean;
  /** Every sum answered inside ⅓×–3× of the expected value. */
  allOk: boolean;
  /** What the player typed and checked, by question id (F2: shown next to the mission load). */
  values: Record<string, number>;
}

export interface EstimatePanelOptions {
  onDone(outcome: EstimateOutcome): void;
  /** Guided tutorial: each sum shows its first step as a nudge; the player still types the answer. */
  guided?: boolean;
}

export interface EstimatePanel {
  root: HTMLElement;
  render(mission: Mission): void;
  destroy(): void;
}

/** Half an order of magnitude either way (MISSOES-V2 §2.1). */
export const withinTolerance = estimateWithinTolerance;

const SUFFIXES: Array<[RegExp, number]> = [
  [/(bi|bilh(ões|ão)?|b)$/i, 1e9],
  [/(mi|milh(ões|ão)?|m)$/i, 1e6],
  [/(mil|k)$/i, 1e3],
];

/** Reads "1.160", "1,160", "1160", "1,2 mil", "12k" in the player's locale; null when it is not a number. */
export function parseEstimate(raw: string, locale: Locale): number | null {
  let text = raw.trim().replace(/\s+/g, '').replace(/[/]s$/i, '');
  if (!text) return null;
  let factor = 1;
  for (const [re, f] of SUFFIXES) {
    if (re.test(text)) {
      text = text.replace(re, '');
      factor = f;
      break;
    }
  }
  const thousands = locale === 'en' ? ',' : '.';
  const decimal = locale === 'en' ? '.' : ',';
  const [intPart = '', decPart, ...rest] = text.split(decimal);
  if (rest.length) return null;
  const groups = intPart.split(thousands);
  if (groups.length > 1 && groups.slice(1).every((g) => /^\d{3}$/.test(g))) {
    text = groups.join('') + (decPart !== undefined ? `.${decPart}` : '');
  } else if (groups.length === 2 && decPart === undefined) {
    text = `${groups[0]}.${groups[1]}`;
  } else if (groups.length === 1) {
    text = intPart + (decPart !== undefined ? `.${decPart}` : '');
  } else {
    return null;
  }
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const value = Number(text) * factor;
  return Number.isFinite(value) ? value : null;
}

function fmt(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: 1 }).format(value);
}

function injectStyles(): void {
  if (document.getElementById('sdq-estimate-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-estimate-styles';
  style.textContent = `
    .sdq-estimate {
      position: fixed; inset: 0; z-index: 15; display: flex; justify-content: center; align-items: flex-start;
      padding: max(16px, env(safe-area-inset-top)) 16px max(24px, env(safe-area-inset-bottom));
      background: var(--sdq-bg-overlay, rgba(6, 5, 9, 0.94)); overflow-y: auto; -webkit-overflow-scrolling: touch;
    }
    .sdq-estimate[hidden] { display: none; }
    .sdq-estimate__card {
      width: min(720px, 100%); margin: auto 0; box-sizing: border-box; padding: 28px 28px 24px;
      background: var(--g-crypt); border: 1px solid var(--g-line-gold); border-radius: var(--g-r-panel);
      color: var(--g-bone); font: 15px/1.5 var(--g-font-body);
    }
    .sdq-estimate__kind { margin: 0 0 4px; font: 500 15px var(--g-font-body); color: var(--g-ash); }
    .sdq-estimate__kind b { color: var(--g-kind, #e3c27a); }
    .sdq-estimate__title { margin: 0 0 6px; font: 700 34px/1.1 var(--g-font-display); text-wrap: balance; }
    .sdq-estimate__sub { margin: 0 0 20px; color: var(--g-ash); max-width: 60ch; }
    .sdq-estimate__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 14px; }
    .sdq-estimate__q { padding: 14px 16px; border-radius: var(--g-r-panel); background: var(--g-stone); }
    .sdq-estimate__q[data-state="ok"] .sdq-estimate__feedback b { color: var(--g-ok); }
    .sdq-estimate__q[data-state="off"] .sdq-estimate__feedback b { color: var(--g-warn); }
    .sdq-estimate__n { display: block; font: 600 13px var(--g-font-body); color: var(--g-dust); margin-bottom: 2px; }
    .sdq-estimate__prompt { margin: 0 0 10px; font-weight: 600; }
    .sdq-estimate__row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .sdq-estimate__row label { flex: 1 1 200px; display: flex; align-items: center; gap: 8px; min-width: 0; }
    .sdq-estimate__row input {
      flex: 1 1 auto; min-width: 0; min-height: 44px; box-sizing: border-box; padding: 0 12px;
      background: var(--g-abyss); color: var(--g-bone); border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl, 4px);
      font: 600 16px var(--g-font-mono); font-variant-numeric: tabular-nums;
    }
    .sdq-estimate__row input:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: 1px; }
    .sdq-estimate__unit { flex: none; color: var(--g-ash); font-size: 14px; }
    .sdq-estimate__btn {
      min-height: 44px; padding: 0 16px; border-radius: var(--g-r-ctl, 4px); cursor: pointer;
      background: var(--g-stone-hi, #2a2433); color: var(--g-bone); border: 1px solid var(--g-line-iron);
      font: 600 15px var(--g-font-body);
    }
    .sdq-estimate__btn:hover { border-color: var(--g-ash); }
    .sdq-estimate__btn--primary { background: var(--g-parchment, #d9c39a); color: var(--g-abyss, #0b0910); border-color: transparent; }
    .sdq-estimate__btn--ghost { background: none; border-color: transparent; color: var(--g-ash); text-decoration: underline; text-underline-offset: 3px; }
    .sdq-estimate__feedback { margin: 10px 0 0; font-size: 14px; color: var(--g-ash); }
    .sdq-estimate__feedback[hidden] { display: none; }
    .sdq-estimate__feedback b { color: var(--g-bone); }
    .sdq-estimate__feedback ol { margin: 6px 0 0; padding-left: 20px; }
    .sdq-estimate__feedback li { margin-bottom: 4px; font-variant-numeric: tabular-nums; }
    .sdq-estimate__foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; margin-top: 20px; }
    .sdq-estimate__score { color: var(--g-dust); font-size: 14px; }
    .sdq-estimate__actions { display: flex; flex-wrap: wrap; gap: 8px; margin-left: auto; }
    .sdq-estimate__note { margin: -8px 0 16px; color: var(--g-dust); font-size: 14px; }
    .sdq-estimate__nudge { margin: -4px 0 10px; color: var(--g-ash); font-size: 14px; }
    .sdq-estimate__nudge[hidden] { display: none; }
    @media (max-width: 900px) {
      .sdq-estimate { padding-top: calc(68px + env(safe-area-inset-top, 0px)); }
    }
    @media (max-width: 600px) {
      .sdq-estimate__card { padding: 20px 16px; }
      .sdq-estimate__title { font-size: 28px; }
      .sdq-estimate__actions { width: 100%; }
      .sdq-estimate__actions .sdq-estimate__btn { flex: 1 1 auto; }
    }
    @media (orientation: landscape) and (max-height: 500px) {
      .sdq-estimate { padding-top: max(12px, env(safe-area-inset-top)); padding-left: calc(104px + env(safe-area-inset-left, 0px)); }
      .sdq-estimate__card { padding: 16px 20px; }
      .sdq-estimate__title { font-size: 24px; }
      .sdq-estimate__sub { margin-bottom: 12px; }
    }
  `;
  document.head.append(style);
}

/** Napkin estimate phase between the request and the requirements (MISSOES-V2 §2.1, M-11). */
export function mountEstimatePanel(container: HTMLElement, options: EstimatePanelOptions): EstimatePanel {
  injectStyles();
  const root = document.createElement('section');
  root.className = 'sdq-estimate';
  root.setAttribute('data-testid', 'estimate-panel');
  root.setAttribute('aria-labelledby', 'sdq-estimate-title');
  container.append(root);

  let results = new Map<string, boolean>();
  let values: Record<string, number> = {};

  const render = (mission: Mission): void => {
    const locale = getLocale();
    results = new Map();
    values = {};
    const card = document.createElement('div');
    card.className = 'sdq-estimate__card';
    const kind = document.createElement('p');
    kind.className = 'sdq-estimate__kind';
    const kindName = document.createElement('b');
    kindName.textContent = mission.kind[locale];
    kind.append(kindName, document.createTextNode(` · ${mission.name[locale]}`));
    const title = document.createElement('h2');
    title.id = 'sdq-estimate-title';
    title.className = 'sdq-estimate__title';
    title.textContent = t('estimate.title');
    const sub = document.createElement('p');
    sub.className = 'sdq-estimate__sub';
    sub.textContent = t('estimate.subtitle');
    card.append(kind, title, sub);
    if (options.guided) {
      const note = document.createElement('p');
      note.className = 'sdq-estimate__note';
      note.textContent = t('estimate.guided');
      card.append(note);
    }

    const score = document.createElement('span');
    score.className = 'sdq-estimate__score';
    score.setAttribute('data-testid', 'estimate-score');
    score.setAttribute('aria-live', 'polite');
    const total = mission.estimate.length;
    const updateScore = (): void => {
      const ok = [...results.values()].filter(Boolean).length;
      score.textContent = results.size ? tReplace('estimate.score', { n: ok, m: total }) : '';
    };

    const list = document.createElement('ol');
    list.className = 'sdq-estimate__list';
    mission.estimate.forEach((q, i) => {
      const li = document.createElement('li');
      li.className = 'sdq-estimate__q';
      li.dataset.state = 'open';
      li.setAttribute('data-testid', `estimate-q-${q.id}`);
      const n = document.createElement('span');
      n.className = 'sdq-estimate__n';
      n.textContent = tReplace('estimate.question', { n: i + 1, m: total });
      const prompt = document.createElement('p');
      prompt.className = 'sdq-estimate__prompt';
      prompt.id = `sdq-estimate-p-${q.id}`;
      prompt.textContent = q.prompt[locale];
      const nudge = document.createElement('p');
      nudge.className = 'sdq-estimate__nudge';
      nudge.setAttribute('data-testid', `estimate-nudge-${q.id}`);
      nudge.hidden = !(options.guided && q.steps[0]);
      if (q.steps[0]) nudge.textContent = q.steps[0][locale];
      const row = document.createElement('div');
      row.className = 'sdq-estimate__row';
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'text';
      input.inputMode = 'decimal';
      input.autocomplete = 'off';
      input.setAttribute('data-testid', `estimate-input-${q.id}`);
      input.setAttribute('aria-describedby', prompt.id);
      input.setAttribute('aria-label', tReplace('estimate.answerLabel', { unit: q.unit[locale] }));
      if (options.guided && q.steps[0]) input.placeholder = t('estimate.guidedPlaceholder');
      const unit = document.createElement('span');
      unit.className = 'sdq-estimate__unit';
      unit.textContent = q.unit[locale];
      label.append(input, unit);
      const check = document.createElement('button');
      check.type = 'button';
      check.className = 'sdq-estimate__btn';
      check.setAttribute('data-testid', `estimate-check-${q.id}`);
      check.textContent = t('estimate.check');
      row.append(label, check);
      const feedback = document.createElement('div');
      feedback.className = 'sdq-estimate__feedback';
      feedback.setAttribute('data-testid', `estimate-feedback-${q.id}`);
      feedback.setAttribute('role', 'status');
      feedback.hidden = true;

      const doCheck = (): void => {
        const value = parseEstimate(input.value, locale);
        if (value == null) {
          feedback.hidden = false;
          feedback.replaceChildren(document.createTextNode(t('estimate.invalid')));
          input.setAttribute('aria-invalid', 'true');
          return;
        }
        input.removeAttribute('aria-invalid');
        const ok = withinTolerance(value, q.answer);
        results.set(q.id, ok);
        values[q.id] = value;
        li.dataset.state = ok ? 'ok' : 'off';
        const head = document.createElement('b');
        head.textContent = ok ? t('estimate.ok') : tReplace('estimate.off', { answer: fmt(q.answer, locale), unit: q.unit[locale] });
        const steps = document.createElement('ol');
        steps.setAttribute('data-testid', `estimate-steps-${q.id}`);
        for (const s of q.steps) {
          const item = document.createElement('li');
          item.textContent = s[locale];
          steps.append(item);
        }
        feedback.replaceChildren(head, steps);
        feedback.hidden = false;
        updateScore();
      };
      check.addEventListener('click', doCheck);
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          doCheck();
        }
      });
      li.append(n, prompt, nudge, row, feedback);
      list.append(li);
    });

    const foot = document.createElement('div');
    foot.className = 'sdq-estimate__foot';
    const actions = document.createElement('div');
    actions.className = 'sdq-estimate__actions';
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'sdq-estimate__btn sdq-estimate__btn--ghost';
    skip.setAttribute('data-testid', 'estimate-skip');
    skip.textContent = t('estimate.skip');
    skip.addEventListener('click', () => options.onDone({ skipped: true, allOk: false, values: { ...values } }));
    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'sdq-estimate__btn sdq-estimate__btn--primary';
    next.setAttribute('data-testid', 'estimate-continue');
    next.textContent = t('estimate.continue');
    next.addEventListener('click', () => {
      for (const q of mission.estimate) {
        const input = root.querySelector<HTMLInputElement>(`[data-testid="estimate-input-${q.id}"]`);
        if (!results.has(q.id) && input?.value.trim()) root.querySelector<HTMLButtonElement>(`[data-testid="estimate-check-${q.id}"]`)?.click();
      }
      const allOk = mission.estimate.length > 0 && mission.estimate.every((q) => results.get(q.id) === true);
      options.onDone({ skipped: false, allOk, values: { ...values } });
    });
    actions.append(skip, next);
    foot.append(score, actions);
    card.append(list, foot);
    root.replaceChildren(card);
  };

  return {
    root,
    render,
    destroy: () => root.remove(),
  };
}
