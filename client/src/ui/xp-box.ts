import { levelOf, BASE_XP, type AchievementId, type Problem, type ProgressOutcome, type XpLine } from '@sdq/shared';
import { t } from '../i18n/t';
import { getLocale } from '../i18n/locale';
import { uiIcon } from '../theme/runes';

function injectStyles(): void {
  if (document.getElementById('sdq-xp-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-xp-styles';
  style.textContent = `
    .sdq-xp { display: grid; gap: 10px; }
    .sdq-xp details > summary { list-style: none; display: flex; align-items: baseline; justify-content: space-between; gap: 12px; min-height: var(--g-touch); cursor: pointer; }
    .sdq-xp details > summary::-webkit-details-marker { display: none; }
    .sdq-xp__gain { font: 600 22px var(--g-font-mono); color: var(--g-unique); }
    .sdq-xp__gain[data-zero="true"] { color: var(--g-ash); font-size: 16px; }
    .sdq-xp__more { font: 500 14px var(--g-font-body); color: var(--g-arcane); text-decoration: underline; text-underline-offset: 3px; }
    .sdq-xp__lines { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 4px; }
    .sdq-xp__lines li { display: flex; justify-content: space-between; gap: 12px; font-size: 14px; color: var(--g-ash); }
    .sdq-xp__lines b { font: 600 13px var(--g-font-mono); color: var(--g-bone); white-space: nowrap; }
    .sdq-xp__lines b[data-negative="true"] { color: var(--g-dust); }
    .sdq-xp__note { margin: 0; font-size: 14px; color: var(--g-ash); }
    .sdq-xp__bar { position: relative; height: 8px; border-radius: 4px; background: var(--g-stone-hi); overflow: hidden; }
    .sdq-xp__fill { position: absolute; top: 0; bottom: 0; left: 0; background: var(--g-arcane); }
    .sdq-xp__hatch { position: absolute; top: 0; bottom: 0; background: repeating-linear-gradient(135deg, var(--g-unique) 0 4px, var(--g-line-gold) 4px 8px); }
    .sdq-xp__level { display: flex; justify-content: space-between; gap: 12px; margin: 0; font: 500 13px var(--g-font-mono); color: var(--g-ash); }
    .sdq-xp__ach { display: grid; grid-template-columns: 28px minmax(0, 1fr); gap: 2px 10px; align-items: start; }
    .sdq-xp__ach svg { width: 26px; height: 26px; color: var(--g-unique); grid-row: span 2; }
    .sdq-xp__ach b { font: 700 15px var(--g-font-body); color: var(--g-unique); }
    .sdq-xp__ach span { font-size: 14px; color: var(--g-ash); line-height: 1.45; }
    .sdq-xp__toast { position: fixed; left: 50%; top: 72px; transform: translateX(-50%); z-index: 70; padding: 10px 16px; border: 1px solid var(--g-unique); border-radius: var(--g-r-panel); background: var(--g-crypt); color: var(--g-bone); font: 700 15px var(--g-font-body); box-shadow: 0 0 0 0 rgba(200, 161, 90, 0.6); animation: sdq-xp-glow 600ms var(--g-ease) 1; }
    @keyframes sdq-xp-glow { from { box-shadow: 0 0 0 8px rgba(200, 161, 90, 0.35); } to { box-shadow: 0 0 0 0 rgba(200, 161, 90, 0); } }
    @media (prefers-reduced-motion: reduce) { .sdq-xp__toast { animation: none; } }
  `;
  document.head.append(style);
}

export function achievementName(id: AchievementId): string {
  return t(`ach.${id}.name`);
}

export function levelLabel(xp: number, short = false): string {
  const l = levelOf(xp);
  return t(short ? 'xp.levelShort' : 'xp.level').replace('{n}', String(l.level)).replace('{title}', t(`level.title.${l.title}`));
}

export function xpLineLabel(line: XpLine, ctx: { problem?: Problem; score?: number }): string {
  switch (line.key) {
    case 'quest': {
      const base = ctx.problem ? BASE_XP[ctx.problem.difficulty] : 0;
      return t('xp.line.quest').replace('{score}', `${ctx.score ?? 0}%`).replace('{base}', String(base));
    }
    case 'incident':
    case 'postmortem':
      return t(`xp.line.${line.key}`).replace('{g}', line.detail ?? '');
    case 'achievement':
      return t('xp.line.achievement').replace('{name}', achievementName(line.detail as AchievementId));
    default:
      return t(`xp.line.${line.key}`);
  }
}

function fmt(n: number): string {
  return new Intl.NumberFormat(getLocale() === 'en' ? 'en-US' : 'pt-BR').format(n);
}

/** XP box of the verdict screen (DESIGN §B.5): gain with the math, level bar, unlocked achievements. */
export function renderXpBox(
  host: HTMLElement,
  outcome: Pick<ProgressOutcome, 'xpGained' | 'breakdown' | 'unlocked'>,
  totalXp: number,
  ctx: { problem?: Problem; score?: number } = {},
): HTMLElement {
  injectStyles();
  const box = document.createElement('div');
  box.className = 'sdq-xp';
  box.setAttribute('data-testid', 'result-xp-box');
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  const gain = document.createElement('span');
  gain.className = 'sdq-xp__gain';
  gain.setAttribute('data-testid', 'result-xp-gained');
  gain.textContent = t('xp.gained').replace('{n}', fmt(outcome.xpGained));
  gain.dataset.zero = String(outcome.xpGained === 0);
  const more = document.createElement('span');
  more.className = 'sdq-xp__more';
  more.textContent = t('xp.details');
  summary.append(gain, more);
  const lines = document.createElement('ul');
  lines.className = 'sdq-xp__lines';
  lines.setAttribute('data-testid', 'result-xp-lines');
  for (const line of outcome.breakdown) {
    const li = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = xpLineLabel(line, ctx);
    const amount = document.createElement('b');
    amount.textContent = `${line.amount >= 0 ? '+' : '−'}${fmt(Math.abs(line.amount))}`;
    amount.dataset.negative = String(line.amount < 0);
    li.append(label, amount);
    lines.append(li);
  }
  details.append(summary, lines);
  box.append(details);
  if (outcome.xpGained === 0 && outcome.breakdown.length > 0) {
    const note = document.createElement('p');
    note.className = 'sdq-xp__note';
    note.textContent = t('xp.none');
    box.append(note);
  }

  const level = levelOf(totalXp);
  const span = Math.max(1, level.next - level.floor);
  const before = Math.max(level.floor, totalXp - outcome.xpGained);
  const bar = document.createElement('div');
  bar.className = 'sdq-xp__bar';
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-valuemin', String(level.floor));
  bar.setAttribute('aria-valuemax', String(level.next));
  bar.setAttribute('aria-valuenow', String(totalXp));
  bar.setAttribute('aria-label', levelLabel(totalXp));
  const fill = document.createElement('span');
  fill.className = 'sdq-xp__fill';
  fill.style.width = `${((before - level.floor) / span) * 100}%`;
  const hatch = document.createElement('span');
  hatch.className = 'sdq-xp__hatch';
  hatch.style.left = `${((before - level.floor) / span) * 100}%`;
  hatch.style.width = `${((totalXp - before) / span) * 100}%`;
  bar.append(fill, hatch);
  const levelRow = document.createElement('p');
  levelRow.className = 'sdq-xp__level';
  levelRow.setAttribute('data-testid', 'result-xp-level');
  const lvl = document.createElement('span');
  lvl.textContent = levelLabel(totalXp);
  const nums = document.createElement('span');
  nums.textContent = `${fmt(totalXp)} / ${fmt(level.next)}`;
  levelRow.append(lvl, nums);
  box.append(bar, levelRow);

  if (outcome.unlocked.length > 0) {
    const list = document.createElement('div');
    list.setAttribute('data-testid', 'result-achievements');
    list.style.display = 'grid';
    list.style.gap = '10px';
    for (const id of outcome.unlocked) {
      const card = document.createElement('div');
      card.className = 'sdq-xp__ach';
      card.dataset.achievement = id;
      const title = document.createElement('b');
      title.textContent = t('xp.achievement').replace('{name}', achievementName(id));
      const desc = document.createElement('span');
      desc.textContent = t(`ach.${id}.desc`);
      card.append(uiIcon('crown'), title, desc);
      list.append(card);
    }
    box.append(list);
  }
  host.replaceChildren(box);
  return box;
}

/** One-time "level up" status message; the glow is skipped with reduced motion. */
export function showLevelUpToast(host: HTMLElement, totalXp: number): HTMLElement {
  injectStyles();
  host.querySelector('.sdq-xp__toast')?.remove();
  const toast = document.createElement('div');
  toast.className = 'sdq-xp__toast';
  toast.setAttribute('role', 'status');
  toast.setAttribute('data-testid', 'level-up-toast');
  const l = levelOf(totalXp);
  toast.textContent = t('xp.levelUp').replace('{n}', String(l.level)).replace('{title}', t(`level.title.${l.title}`));
  host.append(toast);
  window.setTimeout(() => toast.remove(), 4000);
  return toast;
}
