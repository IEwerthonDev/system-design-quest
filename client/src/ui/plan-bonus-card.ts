import { t } from '../i18n/t';
import { starIcon } from './mission-panel';

export interface PlanBonusCardOptions {
  /** Back to the napkin sums and the requirements; the drawing stays as it is. */
  onPlan(): void;
  /** The player already wrote requirements: the button reads "Rever planejamento". */
  hasPlan(): boolean;
}

export interface PlanBonusCard {
  root: HTMLElement;
  refresh(): void;
}

function injectStyles(): void {
  if (document.getElementById('sdq-plan-bonus-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-plan-bonus-styles';
  style.textContent = `
    .sdq-plan-bonus { display: grid; gap: 8px; margin: 12px 0; padding: 12px; border: 1px dashed var(--g-line-gold, var(--g-line-rune)); border-radius: var(--g-r-panel, 6px); background: var(--g-crypt, transparent); color: var(--g-bone); font: 400 14px/1.45 var(--g-font-body); }
    .sdq-plan-bonus__title { margin: 0; display: flex; align-items: center; gap: 6px; font: 700 14px var(--g-font-body); color: var(--g-parchment, var(--g-bone)); }
    .sdq-plan-bonus__body { margin: 0; color: var(--g-ash); font-size: 13px; }
    .sdq-plan-bonus__btn { justify-self: start; min-height: var(--g-touch, 44px); padding: 0 14px; border: 1px solid var(--g-line-gold, var(--g-line-rune)); border-radius: var(--g-r-ctl, 4px); background: none; color: var(--g-bone); font: 600 14px var(--g-font-body); cursor: pointer; }
    .sdq-plan-bonus__btn:hover { background: var(--g-stone); }
    .sdq-plan-bonus__btn:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: 2px; }
  `;
  document.head.append(style);
}

/** "Bônus: planejar antes" (AD-114): planning is optional, worth the planning star, never a gate. */
export function mountPlanBonusCard(opts: PlanBonusCardOptions): PlanBonusCard {
  injectStyles();
  const root = document.createElement('section');
  root.className = 'sdq-plan-bonus';
  root.setAttribute('data-testid', 'plan-bonus');
  const title = document.createElement('h3');
  title.className = 'sdq-plan-bonus__title';
  const titleText = document.createElement('span');
  title.append(starIcon(false), titleText);
  const body = document.createElement('p');
  body.className = 'sdq-plan-bonus__body';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sdq-plan-bonus__btn';
  btn.setAttribute('data-testid', 'plan-bonus-open');
  btn.addEventListener('click', () => opts.onPlan());
  root.append(title, body, btn);
  const refresh = (): void => {
    titleText.textContent = t('plan.card.title');
    body.textContent = t('plan.card.body');
    btn.textContent = t(opts.hasPlan() ? 'plan.card.again' : 'plan.card.cta');
  };
  refresh();
  return { root, refresh };
}
