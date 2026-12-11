import {
  emptyPostmortem,
  getChaosEvent,
  gradePostmortem,
  POSTMORTEM_MAX_ACTIONS,
  POSTMORTEM_SECTION_MAX,
  type IncidentGradeReport,
  type IncidentState,
  type PostmortemActionType,
  type PostmortemContext,
  type PostmortemDraft,
  type PostmortemGrade,
} from '@sdq/shared';
import { t } from '../i18n/t';
import { getLocale } from '../i18n/locale';
import { uiIcon } from '../theme/runes';
import { renderLightMarkdown } from './light-markdown';
import { formatGameTime, timelineText } from './incident-panel';

export interface PostmortemFormOptions {
  state: IncidentState;
  grade: IncidentGradeReport;
  context: PostmortemContext;
  /** Optional AI review (server mentor or the player's own model). Never changes the grade. */
  onReview?: (draft: PostmortemDraft) => Promise<string>;
  onGraded: (draft: PostmortemDraft, grade: PostmortemGrade) => void;
  onClose: () => void;
}

export interface PostmortemForm {
  root: HTMLElement;
  close(): void;
}

function injectStyles(): void {
  if (document.getElementById('sdq-postmortem-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-postmortem-styles';
  style.textContent = `
    .sdq-pm { position: fixed; inset: 0; z-index: 60; overflow-y: auto; padding: 32px 16px; background: color-mix(in srgb, var(--g-abyss) 86%, transparent); font-family: var(--g-font-body); color: var(--g-bone); }
    .sdq-pm__card { position: relative; width: min(820px, 100%); margin: 0 auto; padding: 28px; background: var(--g-crypt); border: 1px solid var(--g-line-gold); border-radius: var(--g-r-panel); box-shadow: var(--g-float); }
    .sdq-pm__head { display: flex; align-items: flex-start; gap: 12px; }
    .sdq-pm__head h2 { flex: 1; margin: 0; font: 700 32px/1.1 var(--g-font-display); }
    .sdq-pm__close { width: var(--g-touch); height: var(--g-touch); display: grid; place-items: center; background: none; border: 1px solid transparent; border-radius: var(--g-r-ctl); color: var(--g-ash); cursor: pointer; }
    .sdq-pm__close:hover { color: var(--g-bone); background: var(--g-stone); border-color: var(--g-line-iron); }
    .sdq-pm__close svg { width: 20px; height: 20px; }
    .sdq-pm__lede { margin: 6px 0 18px; font-size: 15px; color: var(--g-ash); }
    .sdq-pm__stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; margin-bottom: 20px; }
    .sdq-pm__stat { padding: 10px 12px; background: var(--g-stone); border-radius: var(--g-r-panel); }
    .sdq-pm__stat span { display: block; font-size: 13px; color: var(--g-ash); }
    .sdq-pm__stat b { font: 600 20px var(--g-font-mono); }
    .sdq-pm__stat b[data-grade] { color: var(--g-unique); }
    .sdq-pm form { display: grid; gap: 16px; }
    .sdq-pm label, .sdq-pm fieldset { display: grid; gap: 6px; font: 700 15px var(--g-font-body); }
    .sdq-pm fieldset { margin: 0; padding: 0; border: 0; }
    .sdq-pm legend { padding: 0; margin-bottom: 6px; font: 700 15px var(--g-font-body); }
    .sdq-pm textarea, .sdq-pm input[type="text"], .sdq-pm select {
      width: 100%; box-sizing: border-box; min-height: var(--g-touch); padding: 10px 12px; background: var(--g-stone); color: var(--g-bone);
      border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); font: 400 15px/1.5 var(--g-font-body);
    }
    .sdq-pm textarea { min-height: 72px; resize: vertical; }
    .sdq-pm__tl { list-style: none; margin: 0 0 6px; padding: 10px 12px; display: grid; gap: 4px; background: var(--g-stone); border-radius: var(--g-r-panel); font: 400 14px/1.4 var(--g-font-body); color: var(--g-ash); }
    .sdq-pm__tl time { font: 500 12px var(--g-font-mono); color: var(--g-dust); margin-right: 8px; }
    .sdq-pm__action { display: grid; grid-template-columns: 140px minmax(0, 1fr) 160px 44px; gap: 8px; align-items: center; margin-bottom: 8px; }
    .sdq-pm__remove { width: var(--g-touch); height: var(--g-touch); display: grid; place-items: center; background: none; border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl); color: var(--g-ash); cursor: pointer; }
    .sdq-pm__remove svg { width: 16px; height: 16px; }
    .sdq-pm__foot { display: flex; flex-wrap: wrap; gap: 8px; }
    .sdq-pm__grade { display: grid; gap: 12px; padding: 16px; border: 1px solid var(--g-line-gold); border-radius: var(--g-r-panel); }
    .sdq-pm__grade h3 { margin: 0; display: flex; align-items: baseline; gap: 12px; font: 700 18px var(--g-font-body); }
    .sdq-pm__grade h3 b { font: 700 40px/1 var(--g-font-mono); color: var(--g-unique); }
    .sdq-pm__grade h3 span { font: 500 15px var(--g-font-mono); color: var(--g-ash); }
    .sdq-pm__rubric { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
    .sdq-pm__rubric li { display: grid; grid-template-columns: 20px minmax(0, 1fr) auto; gap: 8px; align-items: center; font-size: 15px; }
    .sdq-pm__rubric li svg { width: 18px; height: 18px; color: var(--g-ok); }
    .sdq-pm__rubric li[data-ok="false"] svg { color: var(--g-hot); }
    .sdq-pm__rubric li b { font: 600 13px var(--g-font-mono); color: var(--g-ash); }
    .sdq-pm__review { margin: 0; white-space: pre-line; font-size: 15px; line-height: 1.55; color: var(--g-bone); }
    .sdq-pm__note { margin: 0; font-size: 13px; color: var(--g-dust); }
    @media (max-width: 640px) {
      .sdq-pm { padding: 0; }
      .sdq-pm__card { min-height: 100dvh; border: 0; border-radius: 0; padding: 16px 12px calc(24px + env(safe-area-inset-bottom, 0px)); }
      .sdq-pm__head h2 { font-size: 26px; }
      .sdq-pm__action { grid-template-columns: minmax(0, 1fr) 44px; }
      .sdq-pm__action select { grid-column: 1; }
      .sdq-pm__action input[type="text"] { grid-column: 1 / -1; }
      .sdq-pm__action .sdq-pm__remove { grid-column: 2; grid-row: 1; }
      .sdq-pm__foot .sdq-btn { flex: 1 1 100%; }
    }
  `;
  document.head.append(style);
}

function fmtNum(n: number, digits = 0): string {
  return new Intl.NumberFormat(getLocale() === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: digits }).format(n);
}

const TYPES: PostmortemActionType[] = ['prevent', 'detect', 'mitigate'];

export function mountPostmortemForm(opts: PostmortemFormOptions): PostmortemForm {
  injectStyles();
  const { state, grade } = opts;
  const draft: PostmortemDraft = emptyPostmortem();
  const event = getChaosEvent(state.scenario.eventId);
  const eventName = getLocale() === 'en' ? event?.labelEn : event?.labelPt;
  draft.impact = t('postmortem.impactPrefill')
    .replace('{d}', String(Math.max(0, Math.min(state.t, state.scenario.endAt) - state.scenario.onsetAt)))
    .replace('{failed}', fmtNum(grade.failedRequests))
    .replace('{min}', grade.minAvailability != null ? fmtNum(grade.minAvailability, 2) : '—')
    .replace('{p99}', grade.peakP99 != null ? fmtNum(grade.peakP99) : '—');
  draft.actions = [{ type: 'prevent', text: '' }, { type: 'detect', text: '' }];

  const root = document.createElement('div');
  root.className = 'sdq-pm';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'sdq-pm-title');
  root.setAttribute('data-testid', 'postmortem-form');
  const card = document.createElement('div');
  card.className = 'sdq-pm__card';
  const head = document.createElement('div');
  head.className = 'sdq-pm__head';
  const h2 = document.createElement('h2');
  h2.id = 'sdq-pm-title';
  h2.textContent = `${t('postmortem.title')}: ${eventName ?? state.scenario.eventId}`;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'sdq-pm__close';
  closeBtn.setAttribute('aria-label', t('postmortem.close'));
  closeBtn.setAttribute('data-testid', 'postmortem-close');
  closeBtn.append(uiIcon('close'));
  head.append(h2, closeBtn);
  const lede = document.createElement('p');
  lede.className = 'sdq-pm__lede';
  lede.textContent = t('postmortem.lede');

  const stats = document.createElement('div');
  stats.className = 'sdq-pm__stats';
  const stat = (label: string, value: string, gradeAttr = false): HTMLElement => {
    const el = document.createElement('div');
    el.className = 'sdq-pm__stat';
    const s = document.createElement('span');
    s.textContent = label;
    const b = document.createElement('b');
    b.textContent = value;
    if (gradeAttr) b.dataset.grade = value;
    el.append(s, b);
    return el;
  };
  const secs = (v: number | null, fallback: string) => (v == null ? fallback : `${formatGameTime(v)}`);
  stats.append(
    stat(t('postmortem.incidentGrade'), grade.grade, true),
    stat(t('postmortem.ttd'), secs(grade.ttdS, t('postmortem.none'))),
    stat(t('postmortem.tta'), secs(grade.ttaS, t('postmortem.none'))),
    stat(t('postmortem.ttm'), secs(grade.ttmS, t('postmortem.notMitigated'))),
  );
  stats.setAttribute('data-testid', 'postmortem-stats');

  const form = document.createElement('form');
  form.noValidate = true;
  const area = (key: keyof PostmortemDraft, labelKey: string, ph?: string, rows = 3): HTMLElement => {
    const label = document.createElement('label');
    label.textContent = t(labelKey);
    const ta = document.createElement('textarea');
    ta.rows = rows;
    ta.maxLength = POSTMORTEM_SECTION_MAX;
    ta.value = String(draft[key] ?? '');
    ta.setAttribute('data-testid', `postmortem-${key}`);
    if (ph) ta.placeholder = t(ph);
    ta.addEventListener('input', () => {
      (draft as unknown as Record<string, string>)[key] = ta.value;
    });
    label.append(ta);
    return label;
  };
  const tl = document.createElement('fieldset');
  const tlLegend = document.createElement('legend');
  tlLegend.textContent = t('postmortem.timeline');
  const tlList = document.createElement('ol');
  tlList.className = 'sdq-pm__tl';
  for (const entry of state.timeline) {
    const li = document.createElement('li');
    const time = document.createElement('time');
    time.textContent = `T+${formatGameTime(Math.max(0, entry.t - state.scenario.onsetAt))}`;
    li.append(time, document.createTextNode(timelineText(entry)));
    tlList.append(li);
  }
  tl.append(tlLegend, tlList, area('timelineNotes', 'postmortem.timelineNotes', undefined, 2));

  const actionsSet = document.createElement('fieldset');
  const actionsLegend = document.createElement('legend');
  actionsLegend.textContent = t('postmortem.actions');
  const actionsList = document.createElement('div');
  const addAction = document.createElement('button');
  addAction.type = 'button';
  addAction.className = 'sdq-btn';
  addAction.setAttribute('data-testid', 'postmortem-add-action');
  addAction.textContent = t('postmortem.addAction');
  const renderActions = (): void => {
    actionsList.replaceChildren();
    draft.actions.forEach((a, i) => {
      const row = document.createElement('div');
      row.className = 'sdq-pm__action';
      const sel = document.createElement('select');
      sel.setAttribute('aria-label', `${t('postmortem.type')} ${i + 1}`);
      sel.setAttribute('data-testid', `postmortem-action-type-${i}`);
      for (const type of TYPES) {
        const o = document.createElement('option');
        o.value = type;
        o.textContent = t(`postmortem.type.${type}`);
        o.selected = a.type === type;
        sel.append(o);
      }
      sel.addEventListener('change', () => {
        a.type = sel.value as PostmortemActionType;
      });
      const text = document.createElement('input');
      text.type = 'text';
      text.maxLength = POSTMORTEM_SECTION_MAX;
      text.value = a.text;
      text.placeholder = t('postmortem.actionPh');
      text.setAttribute('aria-label', `${t('postmortem.actions')} ${i + 1}`);
      text.setAttribute('data-testid', `postmortem-action-${i}`);
      text.addEventListener('input', () => {
        a.text = text.value;
      });
      const owner = document.createElement('input');
      owner.type = 'text';
      owner.maxLength = 200;
      owner.value = a.owner ?? '';
      owner.placeholder = t('postmortem.owner');
      owner.setAttribute('aria-label', `${t('postmortem.owner')} ${i + 1}`);
      owner.addEventListener('input', () => {
        a.owner = owner.value;
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'sdq-pm__remove';
      remove.setAttribute('aria-label', t('postmortem.removeAction').replace('{n}', String(i + 1)));
      remove.append(uiIcon('close'));
      remove.addEventListener('click', () => {
        draft.actions.splice(i, 1);
        renderActions();
      });
      row.append(sel, text, owner, remove);
      actionsList.append(row);
    });
    addAction.disabled = draft.actions.length >= POSTMORTEM_MAX_ACTIONS;
  };
  addAction.addEventListener('click', () => {
    draft.actions.push({ type: 'mitigate', text: '' });
    renderActions();
    actionsList.querySelector<HTMLInputElement>(`[data-testid="postmortem-action-${draft.actions.length - 1}"]`)?.focus();
  });
  renderActions();
  actionsSet.append(actionsLegend, actionsList, addAction);

  const result = document.createElement('section');
  result.className = 'sdq-pm__grade';
  result.setAttribute('data-testid', 'postmortem-result');
  result.setAttribute('aria-live', 'polite');
  result.hidden = true;

  const foot = document.createElement('div');
  foot.className = 'sdq-pm__foot';
  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.className = 'sdq-btn sdq-btn--primary';
  submit.setAttribute('data-testid', 'postmortem-submit');
  submit.textContent = t('postmortem.submit');
  foot.append(submit);

  form.append(
    area('summary', 'postmortem.summary', 'postmortem.summaryPh', 2),
    area('impact', 'postmortem.impact', undefined, 2),
    tl,
    area('rootCause', 'postmortem.rootCause', 'postmortem.rootCausePh', 2),
    area('worked', 'postmortem.worked', undefined, 2),
    area('didNotWork', 'postmortem.didNotWork', undefined, 2),
    actionsSet,
    area('lessons', 'postmortem.lessons', undefined, 2),
    foot,
  );

  const showGrade = (g: PostmortemGrade): void => {
    result.hidden = false;
    result.replaceChildren();
    const h3 = document.createElement('h3');
    const letter = document.createElement('b');
    letter.setAttribute('data-testid', 'postmortem-grade');
    letter.textContent = g.grade;
    const score = document.createElement('span');
    score.textContent = `${g.score}/100`;
    h3.append(document.createTextNode(t('postmortem.grade')), letter, score);
    const list = document.createElement('ul');
    list.className = 'sdq-pm__rubric';
    for (const item of g.items) {
      const li = document.createElement('li');
      li.dataset.ok = String(item.points === item.max);
      li.dataset.item = item.id;
      const label = document.createElement('span');
      label.textContent = t(`postmortem.rubric.${item.id}`);
      const pts = document.createElement('b');
      pts.textContent = `${item.points}/${item.max}`;
      li.append(uiIcon(item.points === item.max ? 'check' : 'close'), label, pts);
      list.append(li);
    }
    result.append(h3, list);
    if (opts.onReview) {
      const reviewBtn = document.createElement('button');
      reviewBtn.type = 'button';
      reviewBtn.className = 'sdq-btn';
      reviewBtn.setAttribute('data-testid', 'postmortem-review');
      reviewBtn.textContent = t('postmortem.review');
      const review = document.createElement('p');
      review.className = 'sdq-pm__review';
      review.setAttribute('data-testid', 'postmortem-review-body');
      const note = document.createElement('p');
      note.className = 'sdq-pm__note';
      note.textContent = t('postmortem.reviewNote');
      reviewBtn.addEventListener('click', () => {
        reviewBtn.disabled = true;
        reviewBtn.textContent = t('postmortem.reviewing');
        void opts
          .onReview!(structuredClone(draft))
          .then((text) => {
            renderLightMarkdown(review, text);
          })
          .catch(() => {
            review.textContent = t('postmortem.reviewFailed');
          })
          .finally(() => {
            reviewBtn.disabled = false;
            reviewBtn.textContent = t('postmortem.review');
          });
      });
      result.append(reviewBtn, note, review);
    }
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'sdq-btn';
    back.setAttribute('data-testid', 'postmortem-done');
    back.textContent = t('postmortem.close');
    back.addEventListener('click', () => close());
    result.append(back);
  };

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const g = gradePostmortem(draft, opts.context);
    showGrade(g);
    opts.onGraded(structuredClone(draft), g);
    result.scrollIntoView?.({ block: 'start' });
  });

  card.append(head, lede, stats, form, result);
  root.append(card);
  document.body.append(root);

  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      close();
    }
  };
  const close = (): void => {
    document.removeEventListener('keydown', onKey, true);
    root.remove();
    opts.onClose();
  };
  document.addEventListener('keydown', onKey, true);
  closeBtn.addEventListener('click', close);
  root.querySelector<HTMLTextAreaElement>('textarea')?.focus();
  return { root, close };
}
