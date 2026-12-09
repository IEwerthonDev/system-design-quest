import {
  checkPredicate,
  CONTRACT_WEIGHT,
  componentDisplayName,
  earnsPlanStar,
  PLAN_STAR_ID,
  evaluateMission,
  getChaosEvent,
  isSealed,
  triggeredPitfalls,
  sealGap,
  getMissionEvent,
  typesOf,
  type ArchitectureGraph,
  type ContractReport,
  type FollowUp,
  type GoalTally,
  type JudgeResult,
  type Locale,
  type Mission,
  type MissionEvaluation,
  type SealGap,
} from '@sdq/shared';
import { getLocale } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { uiIcon } from '../theme/runes';
import { starIcon } from './mission-panel';

export interface ResultMissionOptions {
  mission: Mission;
  graph: ArchitectureGraph;
  result: Pick<JudgeResult, 'verdict' | 'score' | 'contract'>;
  /** Stars and questions already in the player's record (shown as earned, no XP again). */
  earned: { stars: readonly string[]; followUps: readonly string[] };
  /** Records a star; returns the XP it gave (0 when it was already earned). */
  onStar(starId: string): number;
  /** Records a passed question; returns the XP it gave (0 when it was already answered). */
  onFollowUp(followUpId: string): number;
  /** The napkin sums landed (this session or an earlier one): half of the planning star (AD-114). */
  estimateOk?: boolean;
  getLocale?(): Locale;
}

export interface SealStatus {
  sealed: boolean;
  /** One thing short of the seal: PASS with goals open, or every goal with a PARTIAL (AD-067). */
  almost: boolean;
  gap: SealGap;
  openSteps: string[];
  evaluation: MissionEvaluation;
}

export interface ResultMissionView extends SealStatus {
  /** The mission's stars on this submission: the three of the ficha and the planning star. */
  stars: { id: string; title: string; done: boolean }[];
}

/** Objective and goals (metas) met on a drawing, at the mission load. */
export function submissionGoals(mission: Mission, graph: ArchitectureGraph, locale: Locale = 'pt-BR'): GoalTally {
  const evaluation = evaluateMission(mission, graph, locale);
  return { objective: evaluation.objectiveDone, met: evaluation.steps.filter((s) => s.done).length, total: evaluation.steps.length };
}

/** The seal of the verdict screen goes through the same `isSealed` as the board, unlocks and achievements (AD-067). */
export function sealStatus(mission: Mission, graph: ArchitectureGraph, result: Pick<JudgeResult, 'verdict' | 'score'>, locale: Locale): SealStatus {
  const evaluation = evaluateMission(mission, graph, locale);
  const check = { verdict: result.verdict, score: result.score, goals: submissionGoals(mission, graph, locale) };
  const gap = sealGap(check);
  return {
    sealed: isSealed(check),
    almost: gap.almost,
    gap,
    openSteps: evaluation.steps.filter((s) => !s.done).map((s) => s.id),
    evaluation,
  };
}

/**
 * "Falta: ..." in plain words: points to 80, the council's PASS, the objective, the open goals by name.
 * The contract (AD-068) is not a seal goal: it reaches the seal through the score, so when points are
 * missing the line says how many the contract cost.
 */
export function sealMissing(mission: Mission, status: SealStatus, locale: Locale, contract?: ContractReport | null): string {
  const parts: string[] = [];
  if (status.gap.needsPass) {
    parts.push(status.gap.scoreShort > 0 ? tReplace('seal.missing.score', { n: status.gap.scoreShort }, locale) : t('seal.missing.pass', locale));
    /* AD-114: the contract only adds. When points are missing and it is not kept yet, say planning can help. */
    const open = contract?.applicable ? Math.round((100 - contract.score) * CONTRACT_WEIGHT) : 0;
    if (status.gap.scoreShort > 0 && open > 0) parts.push(t('seal.missing.contract', locale));
  }
  if (status.gap.objectiveOpen) parts.push(t('seal.missing.objective', locale));
  if (status.openSteps.length) {
    const names = status.openSteps.map((id) => mission.steps.find((s) => s.id === id)?.title[locale] ?? id);
    parts.push(tReplace(names.length === 1 ? 'seal.missing.goal' : 'seal.missing.goals', { goals: names.join(', ') }, locale));
  }
  return parts.join('; ');
}

function setupLine(mission: Mission, fu: FollowUp, locale: Locale): string {
  const parts: string[] = [];
  const nf = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR');
  if (fu.setup.loadMultiplier && fu.setup.loadMultiplier !== 1) {
    parts.push(tReplace('interviewer.setup.load', { x: nf.format(fu.setup.loadMultiplier), rps: nf.format(mission.workload.totalRps * fu.setup.loadMultiplier) }));
  }
  if (fu.setup.event) {
    const targets = fu.setup.target ? [...typesOf(fu.setup.target)] : [];
    const named = mission.disasters.find(
      (d) => d.event === fu.setup.event && (targets.length ? d.target != null && targets.includes(d.target) : d.target == null),
    )?.name[locale];
    const def = getChaosEvent(fu.setup.event) ?? getMissionEvent(fu.setup.event);
    const base = def ? (locale === 'en' ? def.labelEn : def.labelPt) : fu.setup.event;
    const on = targets.length ? ` · ${targets.map((ty) => componentDisplayName(ty)).join(' / ')}` : '';
    const label = named ?? `${base}${on}`;
    parts.push(tReplace('interviewer.setup.event', { name: label }));
  }
  return parts.length ? parts.join(' · ') : t('interviewer.setup.same');
}

function injectStyles(): void {
  if (document.getElementById('sdq-result-mission-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-result-mission-styles';
  style.textContent = `
    .sdq-rmission { display: grid; gap: 14px; font: 15px/1.45 var(--g-font-body); color: var(--g-bone); }
    .sdq-rmission h3 { margin: 0; font: 700 16px var(--g-font-body); }
    .sdq-rmission p { margin: 0; }
    .sdq-rmission__seal { padding: 8px 12px; border-radius: var(--g-r-ctl, 4px); background: var(--g-stone); color: var(--g-ash); font-size: 14px; }
    .sdq-rmission__seal { display: flex; gap: 8px; align-items: flex-start; }
    .sdq-rmission__seal svg { width: 18px; height: 18px; flex: none; margin-top: 1px; color: var(--g-dust); }
    .sdq-rmission__seal[data-sealed="true"] { color: var(--g-bone); }
    .sdq-rmission__seal[data-sealed="true"] svg { color: var(--g-ok); }
    .sdq-rmission__seal[data-pending="true"] svg { color: var(--g-warn); }
    .sdq-rmission__stars { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
    .sdq-rmission__stars li { display: flex; gap: 8px; align-items: baseline; color: var(--g-ash); font-size: 14px; }
    .sdq-rmission__stars li[data-done="true"] { color: var(--g-bone); }
    .sdq-rmission__stars li > span:first-child { width: 16px; flex: none; color: var(--g-dust); align-self: center; }
    .sdq-rmission__stars li[data-done="true"] > span:first-child { color: var(--g-rare, #f0d264); }
    .sdq-rmission__xp { margin-left: auto; font: 600 13px var(--g-font-mono); color: var(--g-arcane); white-space: nowrap; }
    .sdq-rmission__qs { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    .sdq-rmission__q { display: grid; gap: 6px; padding: 10px 12px; border-radius: var(--g-r-ctl, 4px); background: var(--g-stone); }
    .sdq-rmission__q[data-state="pass"] .sdq-rmission__answer strong { color: var(--g-ok); }
    .sdq-rmission__q[data-state="fail"] .sdq-rmission__answer strong { color: var(--g-warn); }
    .sdq-rmission__q b { font-size: 15px; }
    .sdq-rmission__setup { font: 500 13px var(--g-font-mono); color: var(--g-dust); }
    .sdq-rmission__row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .sdq-rmission__btn {
      min-height: 44px; padding: 0 14px; border-radius: var(--g-r-ctl, 4px); cursor: pointer;
      background: var(--g-crypt); color: var(--g-bone); border: 1px solid var(--g-line-iron); font: 600 14px var(--g-font-body);
    }
    .sdq-rmission__btn:hover { border-color: var(--g-ash); }
    .sdq-rmission__btn:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: 2px; }
    .sdq-rmission__answer { font-size: 14px; color: var(--g-ash); }
    .sdq-rmission__answer strong { color: var(--g-bone); }
    .sdq-rmission__note { font-size: 14px; color: var(--g-dust); }
    .sdq-rmission__traps { margin: 0; padding-left: 20px; display: grid; gap: 4px; color: var(--g-ash); }
    .sdq-rmission__traps li::marker { color: var(--g-warn); }
  `;
  document.head.append(style);
}

/** Verdict screen, mission part (M-16): seal, stars with XP and the interviewer's questions after the seal. */
export function renderResultMission(slot: HTMLElement, options: ResultMissionOptions): ResultMissionView {
  injectStyles();
  const loc = options.getLocale?.() ?? getLocale();
  const { mission } = options;
  const status = sealStatus(mission, options.graph, options.result, loc);
  const root = document.createElement('section');
  root.className = 'sdq-rmission';
  root.setAttribute('data-testid', 'result-mission-block');

  const seal = document.createElement('p');
  seal.className = 'sdq-rmission__seal';
  seal.setAttribute('data-testid', 'result-seal');
  seal.dataset.sealed = String(status.sealed);
  seal.dataset.pending = String(status.almost);
  const sealText = document.createElement('span');
  if (status.sealed) sealText.textContent = t('interviewer.sealed');
  else sealText.textContent = tReplace(status.almost ? 'seal.almost' : 'seal.none', { missing: sealMissing(mission, status, loc, options.result.contract) }, loc);
  seal.append(uiIcon(status.sealed ? 'seal' : 'circle'), sealText);
  root.append(seal);

  const traps = triggeredPitfalls(mission, options.graph);
  if (traps.length > 0) {
    const trapTitle = document.createElement('h3');
    trapTitle.textContent = t('pitfalls.title');
    const intro = document.createElement('p');
    intro.className = 'sdq-rmission__note';
    intro.textContent = t('pitfalls.intro');
    const list = document.createElement('ul');
    list.className = 'sdq-rmission__traps';
    list.setAttribute('data-testid', 'result-pitfalls');
    for (const trap of traps) {
      const li = document.createElement('li');
      li.textContent = trap.text[loc];
      list.append(li);
    }
    root.append(trapTitle, intro, list);
  }

  const starsTitle = document.createElement('h3');
  starsTitle.textContent = t('interviewer.stars');
  const stars = document.createElement('ul');
  stars.className = 'sdq-rmission__stars';
  stars.setAttribute('data-testid', 'result-stars');
  const starList: ResultMissionView['stars'] = [];
  const starRow = (id: string, title: string, done: boolean): HTMLLIElement => {
    starList.push({ id, title, done });
    const li = document.createElement('li');
    li.dataset.done = String(done);
    li.setAttribute('data-testid', `result-star-${id}`);
    const mark = document.createElement('span');
    mark.append(starIcon(done));
    const text = document.createElement('span');
    text.textContent = title;
    li.append(mark, text);
    if (done && status.sealed) {
      const gained = options.onStar(id);
      const xp = document.createElement('span');
      xp.className = 'sdq-rmission__xp';
      xp.setAttribute('data-testid', `result-star-xp-${id}`);
      xp.textContent = gained > 0 ? `+${gained} XP` : t('interviewer.earned');
      li.append(xp);
    } else {
      const sr = document.createElement('span');
      sr.className = 'sr-only';
      sr.textContent = ` (${t(done ? 'goals.bonusDone' : 'goals.bonusOpen')})`;
      text.append(sr);
    }
    return li;
  };
  for (const b of mission.bonuses) {
    const done = status.evaluation.bonuses.find((x) => x.id === b.id)?.done ?? false;
    stars.append(starRow(b.id, b.title[loc], done));
  }
  const contract = options.result.contract;
  const planDone =
    options.earned.stars.includes(PLAN_STAR_ID) ||
    earnsPlanStar(options.estimateOk === true, contract?.applicable ? contract.score : null);
  stars.append(starRow(PLAN_STAR_ID, t('plan.star.title'), planDone));
  root.append(starsTitle, stars);
  if (!status.sealed && (planDone || status.evaluation.bonuses.some((b) => b.done))) {
    const note = document.createElement('p');
    note.className = 'sdq-rmission__note';
    note.textContent = t('interviewer.starsAfterSeal');
    root.append(note);
  }

  const qTitle = document.createElement('h3');
  qTitle.textContent = t('interviewer.title');
  root.append(qTitle);
  if (!status.sealed) {
    const note = document.createElement('p');
    note.className = 'sdq-rmission__note';
    note.setAttribute('data-testid', 'interviewer-locked');
    note.textContent = t('interviewer.locked');
    root.append(note);
  } else {
    const intro = document.createElement('p');
    intro.className = 'sdq-rmission__note';
    intro.textContent = t('interviewer.intro');
    const list = document.createElement('ol');
    list.className = 'sdq-rmission__qs';
    list.setAttribute('data-testid', 'interviewer-questions');
    for (const fu of mission.followUps) {
      const li = document.createElement('li');
      li.className = 'sdq-rmission__q';
      li.dataset.state = options.earned.followUps.includes(fu.id) ? 'pass' : 'open';
      li.setAttribute('data-testid', `interviewer-q-${fu.id}`);
      const q = document.createElement('b');
      q.textContent = fu.question[loc];
      const setup = document.createElement('p');
      setup.className = 'sdq-rmission__setup';
      setup.textContent = setupLine(mission, fu, loc);
      const row = document.createElement('div');
      row.className = 'sdq-rmission__row';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sdq-rmission__btn';
      btn.setAttribute('data-testid', `interviewer-answer-${fu.id}`);
      btn.textContent = options.earned.followUps.includes(fu.id) ? t('interviewer.again') : t('interviewer.answer');
      const answer = document.createElement('p');
      answer.className = 'sdq-rmission__answer';
      answer.setAttribute('data-testid', `interviewer-result-${fu.id}`);
      answer.setAttribute('role', 'status');
      answer.hidden = true;
      btn.addEventListener('click', () => {
        const ok = checkPredicate(mission.workload, options.graph, fu.check).ok;
        li.dataset.state = ok ? 'pass' : 'fail';
        const head = document.createElement('strong');
        let line = ok ? t('interviewer.pass') : t('interviewer.fail');
        if (ok) {
          const gained = options.onFollowUp(fu.id);
          line = gained > 0 ? `${line} +${gained} XP` : `${line} ${t('interviewer.earned')}`;
        }
        head.textContent = line;
        answer.replaceChildren(head, document.createTextNode(` ${fu.teaches[loc]}`));
        if (!ok) answer.append(document.createTextNode(` ${t('interviewer.tryAgain')}`));
        answer.hidden = false;
      });
      row.append(btn);
      li.append(q, setup, row, answer);
      list.append(li);
    }
    root.append(intro, list);
  }

  slot.replaceChildren(root);
  return { ...status, stars: starList };
}
