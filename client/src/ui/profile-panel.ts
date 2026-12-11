import { ACHIEVEMENT_IDS, ACHIEVEMENT_XP, levelOf, levelThreshold, totalXp, type ProgressState } from '@sdq/shared';
import { t } from '../i18n/t';
import { getLocale } from '../i18n/locale';
import { uiIcon } from '../theme/runes';
import { achievementName, levelLabel } from './xp-box';

export interface ProfilePanel {
  root: HTMLElement;
  close(): void;
}

function injectStyles(): void {
  if (document.getElementById('sdq-profile-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-profile-styles';
  style.textContent = `
    .sdq-profile { position: fixed; inset: 0; z-index: 60; display: grid; place-items: start center; overflow-y: auto; padding: 40px 16px; background: color-mix(in srgb, var(--g-abyss) 78%, transparent); font-family: var(--g-font-body); color: var(--g-bone); }
    .sdq-profile__card { width: min(720px, 100%); padding: 24px; background: var(--g-crypt); border: 1px solid var(--g-line-rune); border-radius: var(--g-r-panel); box-shadow: var(--g-float); }
    .sdq-profile__head { display: flex; align-items: flex-start; gap: 12px; }
    .sdq-profile__head h2 { flex: 1; margin: 0; font: 700 30px/1.1 var(--g-font-display); }
    .sdq-profile__close { width: var(--g-touch); height: var(--g-touch); display: grid; place-items: center; background: none; border: 1px solid transparent; border-radius: var(--g-r-ctl); color: var(--g-ash); cursor: pointer; }
    .sdq-profile__close:hover { color: var(--g-bone); background: var(--g-stone); border-color: var(--g-line-iron); }
    .sdq-profile__close svg { width: 20px; height: 20px; }
    .sdq-profile__level { margin: 16px 0 4px; font: 700 20px var(--g-font-body); }
    .sdq-profile__xp { margin: 0; font: 600 15px var(--g-font-mono); color: var(--g-arcane); }
    .sdq-profile__track { list-style: none; display: flex; gap: 4px; margin: 16px 0 6px; padding: 0; }
    .sdq-profile__track li { flex: 1; height: 8px; border-radius: 2px; background: var(--g-stone-hi); position: relative; overflow: hidden; }
    .sdq-profile__track li span { position: absolute; inset: 0 auto 0 0; background: var(--g-arcane); }
    .sdq-profile__next { margin: 0 0 8px; font: 500 13px var(--g-font-mono); color: var(--g-ash); }
    .sdq-profile__sync { margin: 0 0 20px; font-size: 14px; color: var(--g-ash); }
    .sdq-profile__sync[data-synced="true"] { color: var(--g-ok); }
    .sdq-profile h3 { margin: 0 0 12px; font: 700 18px var(--g-font-body); }
    .sdq-profile__grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; }
    .sdq-profile__ach { display: grid; grid-template-columns: 28px minmax(0, 1fr); align-content: start; gap: 2px 10px; padding: 12px; background: var(--g-stone); border-radius: var(--g-r-panel); }
    .sdq-profile__ach svg { width: 24px; height: 24px; color: var(--g-unique); grid-row: span 3; }
    .sdq-profile__ach b { font: 700 15px var(--g-font-body); color: var(--g-unique); }
    .sdq-profile__ach p { margin: 0; font-size: 14px; line-height: 1.4; color: var(--g-ash); }
    .sdq-profile__ach small { font: 500 12px var(--g-font-mono); color: var(--g-dust); }
    .sdq-profile__ach[data-locked="true"] svg { color: var(--g-dust); }
    .sdq-profile__ach[data-locked="true"] b { color: var(--g-ash); }
    @media (max-width: 640px) {
      .sdq-profile { padding: 0; }
      .sdq-profile__card { min-height: 100dvh; border: 0; border-radius: 0; padding: 16px 12px 32px; }
    }
  `;
  document.head.append(style);
}

/** Level, Fibonacci track and the achievements grid (locked ones shown with their requirement). */
export function mountProfilePanel(state: ProgressState, opts: { synced: boolean; onClose?: () => void }): ProfilePanel {
  injectStyles();
  const xp = totalXp(state);
  const level = levelOf(xp);
  const fmt = (n: number) => new Intl.NumberFormat(getLocale() === 'en' ? 'en-US' : 'pt-BR').format(n);
  const root = document.createElement('div');
  root.className = 'sdq-profile';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'sdq-profile-title');
  root.setAttribute('data-testid', 'profile-panel');
  const card = document.createElement('div');
  card.className = 'sdq-profile__card';
  const head = document.createElement('div');
  head.className = 'sdq-profile__head';
  const h2 = document.createElement('h2');
  h2.id = 'sdq-profile-title';
  h2.textContent = t('profile.title');
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'sdq-profile__close';
  closeBtn.setAttribute('aria-label', t('profile.close'));
  closeBtn.setAttribute('data-testid', 'profile-close');
  closeBtn.append(uiIcon('close'));
  head.append(h2, closeBtn);

  const lvl = document.createElement('p');
  lvl.className = 'sdq-profile__level';
  lvl.textContent = levelLabel(xp);
  const total = document.createElement('p');
  total.className = 'sdq-profile__xp';
  total.setAttribute('data-testid', 'profile-xp');
  total.textContent = t('xp.total').replace('{xp}', fmt(xp));

  const track = document.createElement('ol');
  track.className = 'sdq-profile__track';
  track.setAttribute('aria-hidden', 'true');
  const first = Math.max(1, level.level - 3);
  for (let l = first; l < first + 8; l++) {
    const li = document.createElement('li');
    const lo = levelThreshold(l);
    const hi = levelThreshold(l + 1);
    const fill = document.createElement('span');
    fill.style.width = `${Math.max(0, Math.min(1, (xp - lo) / Math.max(1, hi - lo))) * 100}%`;
    li.title = `${l} · ${fmt(lo)}`;
    li.append(fill);
    track.append(li);
  }
  const next = document.createElement('p');
  next.className = 'sdq-profile__next';
  next.textContent = t('profile.track').replace('{next}', fmt(level.next));
  const sync = document.createElement('p');
  sync.className = 'sdq-profile__sync';
  sync.dataset.synced = String(opts.synced);
  sync.textContent = t(opts.synced ? 'profile.synced' : 'profile.local');

  const achTitle = document.createElement('h3');
  achTitle.textContent = t('profile.achievements');
  const grid = document.createElement('ul');
  grid.className = 'sdq-profile__grid';
  for (const id of ACHIEVEMENT_IDS) {
    const unlockedAt = state.achievements[id];
    const li = document.createElement('li');
    li.className = 'sdq-profile__ach';
    li.dataset.locked = String(!unlockedAt);
    li.setAttribute('data-testid', `profile-ach-${id}`);
    const b = document.createElement('b');
    b.textContent = achievementName(id);
    const p = document.createElement('p');
    p.textContent = t(`ach.${id}.desc`);
    const small = document.createElement('small');
    small.textContent = `${t(unlockedAt ? 'profile.unlocked' : 'profile.locked')} · +${ACHIEVEMENT_XP[id]} XP`;
    li.append(uiIcon(unlockedAt ? 'crown' : 'circle'), b, p, small);
    grid.append(li);
  }
  card.append(head, lvl, total, track, next, sync, achTitle, grid);
  root.append(card);
  document.body.append(root);

  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      close();
    }
  };
  const close = (): void => {
    document.removeEventListener('keydown', onKey, true);
    root.remove();
    opts.onClose?.();
  };
  document.addEventListener('keydown', onKey, true);
  closeBtn.addEventListener('click', close);
  root.addEventListener('click', (ev) => {
    if (ev.target === root) close();
  });
  closeBtn.focus();
  return { root, close };
}
