import { formatMetric, getMission, type ArchitectureGraph, type Locale } from '@sdq/shared';
import { getLocale } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { uiIcon } from '../theme/runes';
import { MQ } from '../ui/breakpoints';
import { checkDiagnosisFix, type DailyDiagnosis, type DiagnosisMiss } from './daily-diagnosis';

export interface DiagnosisCheckOptions {
  diagnosis: DailyDiagnosis;
  getGraph: () => ArchitectureGraph;
  /** Records today's fix; returns the XP it gave (0 when today was already fixed) and the streak after it. */
  onFixed: (date: string) => { xp: number; streak: number };
  getLocale?: () => Locale;
}

export interface DiagnosisCheck {
  root: HTMLElement;
  /** Runs the check on the current drawing (the button does the same). */
  check(): boolean;
  destroy(): void;
}

const STYLE_ID = 'sdq-diagnosis-check-styles';

function injectStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .sdq-diag {
      position: fixed; z-index: 24; left: 50%; transform: translateX(-50%);
      bottom: calc(84px + env(safe-area-inset-bottom, 0px));
      width: min(440px, calc(100vw - 24px)); box-sizing: border-box;
      display: grid; gap: 8px; padding: 12px 14px;
      background: var(--g-crypt); color: var(--g-bone);
      border: 1px solid var(--g-line-rune); border-radius: var(--g-r-panel);
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
      font: 400 14px/1.45 var(--g-font-body);
    }
    .sdq-diag[data-collapsed="true"] .sdq-diag__body { display: none; }
    .sdq-diag__head { display: flex; align-items: center; gap: 8px; }
    .sdq-diag__title { margin: 0; flex: 1; min-width: 0; font: 700 14px var(--g-font-body); }
    .sdq-diag__toggle {
      min-width: var(--g-touch, 44px); min-height: 32px; background: none; border: 0; color: var(--g-dust);
      cursor: pointer; font: 600 13px var(--g-font-body);
    }
    .sdq-diag__body { display: grid; gap: 8px; }
    .sdq-diag__body p { margin: 0; }
    .sdq-diag__threat { color: var(--g-warn); }
    .sdq-diag__btn {
      justify-self: start; min-height: var(--g-touch, 44px); padding: 0 16px; cursor: pointer;
      background: var(--g-arcane); color: var(--g-abyss); border: 0; border-radius: var(--g-r-ctl);
      font: 700 14px var(--g-font-body);
    }
    .sdq-diag__btn:focus-visible, .sdq-diag__toggle:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: 2px; }
    .sdq-diag__result { display: grid; gap: 4px; }
    .sdq-diag__result[hidden] { display: none; }
    .sdq-diag__result strong { display: inline-flex; gap: 6px; align-items: center; }
    .sdq-diag__result strong .sdq-icon { width: 16px; height: 16px; }
    .sdq-diag[data-state="fixed"] .sdq-diag__result strong { color: var(--g-ok, #8fd19e); }
    .sdq-diag[data-state="broken"] .sdq-diag__result strong { color: var(--g-hot); }
    .sdq-diag__result ul { margin: 0; padding-left: 18px; color: var(--g-ash); }
    @media ${MQ.portrait} {
      .sdq-diag { bottom: var(--sdq-diag-bottom, calc(132px + env(safe-area-inset-bottom, 0px))); padding: 10px 12px; }
    }
    @media ${MQ.landscape} {
      .sdq-diag {
        left: auto; transform: none; padding: 10px 12px; overflow: auto;
        right: var(--sdq-diag-right, 8px); bottom: var(--sdq-diag-bottom, 8px);
        width: var(--sdq-diag-width, min(340px, 46vw)); max-height: var(--sdq-diag-max-height, 70vh);
      }
    }
  `;
  document.head.append(style);
}

const CMP: Record<string, string> = { lt: '<', lte: '≤', gt: '>', gte: '≥', eq: '=' };

function missLine(miss: DiagnosisMiss, loc: Locale): string {
  if (miss.kind === 'shape') return t('diag.miss.shape', loc);
  return tReplace(
    'diag.miss.metric',
    {
      metric: t(`goals.gauge.${miss.metric}`, loc),
      value: formatMetric(miss.metric, miss.value, loc),
      target: `${CMP[miss.cmp] ?? miss.cmp} ${formatMetric(miss.metric, miss.target, loc)}`,
    },
    loc,
  );
}

/** What the planted fault was, revealed once the player fixes it. */
export function faultReveal(diagnosis: Pick<DailyDiagnosis, 'fault' | 'faultNode'>, loc: Locale): string {
  return tReplace(`diag.fault.${diagnosis.fault}`, { node: diagnosis.faultNode ?? '' }, loc);
}

/**
 * Free lab card for the daily diagnosis: the player fixes the drawing, then checks it here. The check
 * is the same predicate the broken drawing failed (the mission goal, under the day's disaster when there
 * is one); passing gives a small XP once per day and keeps the daily streak.
 */
export function mountDiagnosisCheck(host: HTMLElement, options: DiagnosisCheckOptions): DiagnosisCheck {
  injectStyles();
  const loc = (): Locale => options.getLocale?.() ?? getLocale();
  const { diagnosis } = options;
  const mission = getMission(diagnosis.missionId);

  const root = document.createElement('section');
  root.className = 'sdq-diag';
  root.setAttribute('data-canvas-occluder', '');
  root.setAttribute('data-testid', 'diagnosis-check');
  root.setAttribute('aria-labelledby', 'sdq-diag-title');
  root.dataset.state = 'open';
  root.dataset.collapsed = 'false';

  const head = document.createElement('div');
  head.className = 'sdq-diag__head';
  const title = document.createElement('h2');
  title.className = 'sdq-diag__title';
  title.id = 'sdq-diag-title';
  title.textContent = tReplace('diag.title', { kind: mission?.kind[loc()] ?? '' }, loc());
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'sdq-diag__toggle';
  toggle.setAttribute('data-testid', 'diagnosis-toggle');
  toggle.setAttribute('aria-expanded', 'true');
  toggle.textContent = t('diag.hide', loc());
  head.append(uiIcon('eye'), title, toggle);

  const body = document.createElement('div');
  body.className = 'sdq-diag__body';
  const goal = document.createElement('p');
  goal.textContent = tReplace('diag.goal', { goal: mission?.objective.text[loc()] ?? '' }, loc());
  body.append(goal);
  if (diagnosis.disaster) {
    const threat = document.createElement('p');
    threat.className = 'sdq-diag__threat';
    threat.setAttribute('data-testid', 'diagnosis-disaster');
    threat.textContent = tReplace('diag.disaster', { name: diagnosis.disaster.name[loc()] }, loc());
    body.append(threat);
  }
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sdq-diag__btn';
  btn.setAttribute('data-testid', 'diagnosis-check-btn');
  btn.textContent = t('diag.check', loc());
  const result = document.createElement('div');
  result.className = 'sdq-diag__result';
  result.setAttribute('data-testid', 'diagnosis-result');
  result.setAttribute('role', 'status');
  result.hidden = true;
  body.append(btn, result);
  root.append(head, body);
  host.append(root);

  const place = (): void => {
    const canvas = document.querySelector<HTMLElement>('[data-testid="blueprint-canvas"]');
    const r = canvas?.getBoundingClientRect();
    const touch = typeof window.matchMedia === 'function' && window.matchMedia(MQ.touch).matches;
    if (!r || r.height === 0 || !touch) {
      for (const v of ['--sdq-diag-bottom', '--sdq-diag-right', '--sdq-diag-width', '--sdq-diag-max-height']) root.style.removeProperty(v);
      return;
    }
    if (canvas && resize && observed !== canvas) {
      resize.disconnect();
      resize.observe(canvas);
      observed = canvas;
    }
    root.style.setProperty('--sdq-diag-bottom', `${Math.round(window.innerHeight - r.bottom + 8)}px`);
    root.style.setProperty('--sdq-diag-right', `${Math.round(window.innerWidth - r.right + 8)}px`);
    root.style.setProperty('--sdq-diag-width', `${Math.round(Math.min(340, r.width * 0.46))}px`);
    root.style.setProperty('--sdq-diag-max-height', `${Math.round(r.height - 16)}px`);
  };
  let observed: HTMLElement | null = null;
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
  let frame = requestAnimationFrame(place);
  const onWindow = (): void => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(place);
  };
  window.addEventListener('resize', onWindow);

  toggle.addEventListener('click', () => {
    const collapsed = root.dataset.collapsed !== 'true';
    root.dataset.collapsed = String(collapsed);
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.textContent = t(collapsed ? 'diag.show' : 'diag.hide', loc());
  });

  const check = (): boolean => {
    const verdict = checkDiagnosisFix(diagnosis, options.getGraph());
    const l = loc();
    const headLine = document.createElement('strong');
    root.dataset.state = verdict.fixed ? 'fixed' : 'broken';
    if (verdict.fixed) {
      const { xp, streak } = options.onFixed(diagnosis.date);
      const reward = xp > 0 ? tReplace('diag.fixed.xp', { xp }, l) : t('diag.fixed.again', l);
      headLine.append(uiIcon('check'), document.createTextNode(`${t('diag.fixed', l)} ${reward}`));
      const why = document.createElement('p');
      why.textContent = `${faultReveal(diagnosis, l)} ${t('diag.fixed.why', l)}`;
      const streakLine = document.createElement('p');
      streakLine.setAttribute('data-testid', 'diagnosis-streak');
      streakLine.textContent = streak === 1 ? t('diag.streak.one', l) : tReplace('diag.streak', { n: streak }, l);
      result.replaceChildren(headLine, why, streakLine);
    } else {
      headLine.append(uiIcon('close'), document.createTextNode(t('diag.broken', l)));
      const list = document.createElement('ul');
      for (const miss of verdict.misses) {
        const li = document.createElement('li');
        li.textContent = missLine(miss, l);
        list.append(li);
      }
      result.replaceChildren(headLine, list);
    }
    result.hidden = false;
    return verdict.fixed;
  };
  btn.addEventListener('click', () => void check());

  return {
    root,
    check,
    destroy: () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', onWindow);
      resize?.disconnect();
      root.remove();
    },
  };
}
