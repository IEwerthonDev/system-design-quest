import {
  getComponentsForTier,
  getChaosEvent,
  listChaosEvents,
  listProblems,
  localizeProblem,
  URL_SHORTENER,
} from '@sdq/shared';
import { getLocale, LOCALE_CHANGE_EVENT, setLocale } from '../i18n/locale';
import { t } from '../i18n/t';
import { markIntroSeen } from '../storage/intro';
import { runeIcon, uiIcon } from '../theme/runes';
import { brandLogo } from './brand-logo';
import { mountLandingStage, type LandingStage } from '../landing/landing-stage';

export interface LandingOptions {
  /** "Jogar agora, sem login" → Quest board with the URL shortener first. */
  onPlayGuest(): void;
  /** "Entrar com Google" (existing OAuth flow). */
  onSignIn(): void;
  storage?: Storage;
  /** Tests: skip the live stage (no layout in jsdom). */
  lazyStage?: boolean;
}

export interface Landing {
  root: HTMLElement;
  destroy(): void;
}

function injectStyles(): void {
  if (document.getElementById('sdq-landing-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-landing-styles';
  style.textContent = `
    .sdq-landing {
      position: fixed;
      inset: 0;
      z-index: 30;
      overflow-y: auto;
      background: var(--g-abyss);
      color: var(--g-bone);
      font: 400 17px/1.55 var(--g-font-body);
    }
    .sdq-landing__in { width: min(1240px, 100%); margin: 0 auto; padding: 0 32px; }
    .sdq-landing__top { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 16px 0; }
    .sdq-landing__brand { display: inline-flex; align-items: center; gap: 10px; font: 700 26px/1 var(--g-font-display); color: var(--g-bone); }
    .sdq-landing__brand img { display: block; height: 40px; width: auto; }
    .sdq-landing__top-actions { display: flex; align-items: center; gap: 8px; }
    .sdq-landing__locale { display: inline-flex; border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); }
    .sdq-landing__locale button {
      min-width: var(--g-touch); min-height: var(--g-touch); padding: 0 10px; border: 0; background: none;
      color: var(--g-ash); font: 600 13px var(--g-font-mono); cursor: pointer;
    }
    .sdq-landing__locale button[aria-pressed="true"] { background: var(--g-arcane-night); color: var(--g-bone); }
    .sdq-landing__hero {
      display: grid; grid-template-columns: 5fr 7fr; gap: 48px; align-items: center;
      padding: 48px 0 96px;
    }
    .sdq-landing__h1 { margin: 0 0 20px; font: 700 clamp(44px, 4.7vw, 68px)/1.02 var(--g-font-display); text-wrap: balance; }
    .sdq-landing__lede { margin: 0 0 28px; color: var(--g-ash); font-size: 19px; max-width: 34em; }
    .sdq-landing__lede b { color: var(--g-bone); font-weight: 700; }
    .sdq-landing__ctas { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 20px; }
    .sdq-landing__ctas .sdq-btn { min-height: 56px; padding: 0 24px; font-size: 18px; }
    .sdq-landing__fine { margin: 0; color: var(--g-dust); font-size: 15px; max-width: 30em; }
    .sdq-landing__stage {
      margin: 0 -32px 0 0; min-width: 0;
      background: var(--g-crypt); border: 1px solid var(--g-line-iron); border-right: 0;
      border-radius: var(--g-r-panel) 0 0 var(--g-r-panel);
    }
    .sdq-landing__h2 { margin: 0 0 12px; font: 700 clamp(32px, 3.4vw, 44px)/1.08 var(--g-font-display); text-wrap: balance; max-width: 16em; }
    .sdq-landing__section { padding: 0 0 96px; }
    .sdq-landing__section > p { margin: 0 0 32px; color: var(--g-ash); max-width: 40em; }
    .sdq-landing__steps { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: 3fr 3fr 4fr 3fr; gap: 16px; align-items: start; }
    .sdq-landing__step h3 { margin: 0 0 10px; font: 700 18px var(--g-font-body); display: flex; gap: 10px; }
    .sdq-landing__step h3 span { font-family: var(--g-font-mono); color: var(--g-arcane); }
    .sdq-landing__step-body { padding: 16px; background: var(--g-crypt); border: 1px solid var(--g-line-iron); border-radius: var(--g-r-panel); font-size: 15px; color: var(--g-ash); display: grid; gap: 10px; }
    .sdq-landing__step-body p { margin: 0; }
    .sdq-landing__stats { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .sdq-landing__stat { padding: 8px 10px; background: var(--g-stone); border-radius: var(--g-r-panel); }
    .sdq-landing__stat dt { font-size: 13px; color: var(--g-dust); }
    .sdq-landing__stat dd { margin: 0; font: 600 18px var(--g-font-mono); color: var(--g-bone); }
    .sdq-landing__reqs { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    .sdq-landing__reqs li { display: grid; grid-template-columns: 18px 1fr; gap: 8px; color: var(--g-bone); }
    .sdq-landing__reqs svg { width: 18px; height: 18px; color: var(--g-ok); margin-top: 2px; }
    .sdq-landing__chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .sdq-landing__chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 8px; border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl); color: var(--g-bone); font-size: 14px; }
    .sdq-landing__chip svg { width: 16px; height: 16px; }
    .sdq-landing__verdict { font: 700 18px var(--g-font-body); color: var(--g-ok); }
    .sdq-landing__verdict b { font: 600 22px var(--g-font-mono); color: var(--g-bone); margin-left: 8px; }
    .sdq-landing__verdict small { font: 500 14px var(--g-font-mono); color: var(--g-dust); }
    .sdq-landing__quote { color: var(--g-bone); }
    .sdq-landing__facts { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; column-gap: 48px; }
    .sdq-landing__facts li { display: grid; grid-template-columns: 86px 1fr; gap: 12px; padding: 16px 0; border-top: 1px solid var(--g-line-iron); color: var(--g-ash); }
    .sdq-landing__facts b { color: var(--g-bone); }
    .sdq-landing__facts .sdq-landing__num { font: 600 22px var(--g-font-mono); color: var(--g-bone); }
    .sdq-landing__close {
      display: flex; align-items: center; justify-content: space-between; gap: 24px; flex-wrap: wrap;
      padding: 32px 0; border-top: 1px solid var(--g-line-iron); border-bottom: 1px solid var(--g-line-iron);
    }
    .sdq-landing__close p { margin: 0; font-size: 20px; }
    .sdq-landing__close small { display: block; color: var(--g-dust); font-size: 14px; }
    .sdq-landing__foot { display: flex; gap: 24px; padding: 24px 0 48px; color: var(--g-dust); font-size: 14px; }
    .sdq-landing__foot a { color: var(--g-arcane); min-height: var(--g-touch); display: inline-flex; align-items: center; }
    @media (max-width: 1000px) {
      .sdq-landing__hero { grid-template-columns: 1fr; gap: 32px; padding: 24px 0 64px; }
      .sdq-landing__stage { margin: 0 -32px; border-right: 1px solid var(--g-line-iron); border-radius: 0; border-left: 0; }
      .sdq-landing__steps { grid-template-columns: 1fr 1fr; }
    }
    @media (max-width: 640px) {
      .sdq-landing__in { padding: 0 16px; }
      .sdq-landing__stage { margin: 0 -16px; }
      .sdq-landing__brand img { height: 36px; }
      .sdq-landing__signin-top { display: none; }
      .sdq-landing__h1 { font-size: 44px; }
      .sdq-landing__lede { font-size: 17px; }
      .sdq-landing__ctas .sdq-btn { width: 100%; }
      .sdq-landing__steps, .sdq-landing__facts { grid-template-columns: 1fr; }
      .sdq-landing__section { padding-bottom: 64px; }
      .sdq-landing__close .sdq-btn { width: 100%; }
    }
  `;
  document.head.append(style);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/** Sets text with a single **bold** segment, without innerHTML. */
function richText(target: HTMLElement, text: string): void {
  target.replaceChildren();
  const parts = text.split(/\*\*(.+?)\*\*/g);
  parts.forEach((part, i) => {
    if (!part) return;
    target.append(i % 2 === 1 ? el('b', undefined, part) : document.createTextNode(part));
  });
}

export function mountLanding(container: HTMLElement, options: LandingOptions): Landing {
  injectStyles();
  const tt = (key: string): string => t(key, getLocale(options.storage), options.storage);
  const root = el('div', 'sdq-landing');
  root.setAttribute('data-testid', 'landing');
  const inner = el('div', 'sdq-landing__in');

  /* top */
  const top = el('header', 'sdq-landing__top');
  const brand = el('span', 'sdq-landing__brand');
  brand.append(brandLogo('sdq-landing__logo'));
  const topActions = el('div', 'sdq-landing__top-actions');
  const locale = el('div', 'sdq-landing__locale');
  locale.setAttribute('role', 'group');
  locale.setAttribute('aria-label', 'Language / Idioma');
  const enBtn = el('button', undefined, 'EN');
  enBtn.type = 'button';
  enBtn.lang = 'en';
  enBtn.setAttribute('data-testid', 'landing-locale-en');
  const ptBtn = el('button', undefined, 'PT');
  ptBtn.type = 'button';
  ptBtn.lang = 'pt-BR';
  ptBtn.setAttribute('data-testid', 'landing-locale-pt-BR');
  locale.append(enBtn, ptBtn);
  const signInTop = el('button', 'sdq-btn sdq-btn--ghost sdq-landing__signin-top');
  signInTop.type = 'button';
  signInTop.setAttribute('data-testid', 'landing-signin-top');
  topActions.append(locale, signInTop);
  top.append(brand, topActions);

  /* hero */
  const main = el('main');
  const hero = el('section', 'sdq-landing__hero');
  hero.setAttribute('aria-labelledby', 'sdq-landing-h1');
  const heroText = el('div');
  const h1 = el('h1', 'sdq-landing__h1');
  h1.id = 'sdq-landing-h1';
  const lede = el('p', 'sdq-landing__lede');
  const ctas = el('div', 'sdq-landing__ctas');
  const playBtn = el('button', 'sdq-btn sdq-btn--primary');
  playBtn.type = 'button';
  playBtn.setAttribute('data-testid', 'landing-play-guest');
  const signInBtn = el('button', 'sdq-btn');
  signInBtn.type = 'button';
  signInBtn.setAttribute('data-testid', 'landing-signin');
  ctas.append(playBtn, signInBtn);
  const fine = el('p', 'sdq-landing__fine');
  heroText.append(h1, lede, ctas, fine);
  const stageHost = el('figure', 'sdq-landing__stage');
  stageHost.setAttribute('data-testid', 'landing-stage');
  stageHost.style.margin = '';
  hero.append(heroText, stageHost);

  /* one quest */
  const flow = el('section', 'sdq-landing__section');
  flow.setAttribute('aria-labelledby', 'sdq-landing-flow');
  const flowH = el('h2', 'sdq-landing__h2');
  flowH.id = 'sdq-landing-flow';
  const flowP = el('p');
  const steps = el('ol', 'sdq-landing__steps');
  flow.append(flowH, flowP, steps);

  /* facts */
  const facts = el('section', 'sdq-landing__section');
  facts.setAttribute('aria-labelledby', 'sdq-landing-facts');
  const factsH = el('h2', 'sdq-landing__h2');
  factsH.id = 'sdq-landing-facts';
  const factsList = el('ul', 'sdq-landing__facts');
  factsList.setAttribute('data-testid', 'landing-facts');
  facts.append(factsH, factsList);

  /* close + footer */
  const close = el('section', 'sdq-landing__close');
  const closeText = el('p');
  const closeBtn = el('button', 'sdq-btn sdq-btn--primary');
  closeBtn.type = 'button';
  closeBtn.setAttribute('data-testid', 'landing-play-guest-bottom');
  close.append(closeText, closeBtn);
  const foot = el('footer', 'sdq-landing__foot');
  const repo = el('a');
  repo.href = 'https://github.com/IEwerthonDev/system-design-quest';
  repo.rel = 'noopener';
  repo.target = '_blank';
  const made = el('span');
  foot.append(repo, made);

  main.append(hero, flow, facts, close);
  inner.append(top, main, foot);
  root.append(inner);
  container.append(root);

  const play = (): void => {
    markIntroSeen(options.storage);
    options.onPlayGuest();
  };
  const signIn = (): void => {
    markIntroSeen(options.storage);
    options.onSignIn();
  };
  playBtn.addEventListener('click', play);
  closeBtn.addEventListener('click', play);
  signInBtn.addEventListener('click', signIn);
  signInTop.addEventListener('click', signIn);
  enBtn.addEventListener('click', () => setLocale('en', options.storage));
  ptBtn.addEventListener('click', () => setLocale('pt-BR', options.storage));

  /** Example names come from the same catalogue as the count, so text and number agree. */
  const failureExamples = (loc: string): string => {
    const names = (['instance_crash', 'network_partition', 'cache_stampede', 'az_failure'] as const)
      .map((id) => getChaosEvent(id))
      .filter((d): d is NonNullable<typeof d> => Boolean(d))
      .map((d) => (loc === 'en' ? d.labelEn : d.labelPt.toLowerCase()));
    return names.join(', ');
  };

  const counts = {
    quests: listProblems().length,
    components: getComponentsForTier(2).length,
    failures: listChaosEvents().length,
  };

  const renderSteps = (): void => {
    const loc = getLocale(options.storage);
    const quest = localizeProblem(URL_SHORTENER, loc);
    const fmt = new Intl.NumberFormat(loc === 'en' ? 'en-US' : 'pt-BR');
    const short = (n: number): string =>
      n >= 1_000_000 ? `${fmt.format(n / 1_000_000)}M` : n >= 1000 ? `${fmt.format(n / 1000)}k` : fmt.format(n);
    const m = URL_SHORTENER.metrics;
    const step = (n: number, key: string, body: HTMLElement[]): HTMLLIElement => {
      const li = el('li', 'sdq-landing__step');
      const h = el('h3');
      h.append(el('span', undefined, String(n)), document.createTextNode(tt(key)));
      const b = el('div', 'sdq-landing__step-body');
      b.append(...body);
      li.append(h, b);
      return li;
    };
    const stats = el('dl', 'sdq-landing__stats');
    for (const [k, v] of [
      ['landing.step1.dau', short(m.dau ?? 0)],
      ['landing.step1.reads', short(m.readRps ?? 0)],
      ['landing.step1.writes', short(m.writeRps ?? 0)],
      ['landing.step1.storage', `${fmt.format(m.storageGb ?? 0)} GB`],
    ] as const) {
      const d = el('div', 'sdq-landing__stat');
      d.append(el('dt', undefined, tt(k)), el('dd', undefined, v));
      stats.append(d);
    }
    const reqs = el('ul', 'sdq-landing__reqs');
    for (const r of quest.suggestedRequirements?.nonFunctional ?? []) {
      const li = el('li');
      li.append(uiIcon('check'), el('span', undefined, r));
      reqs.append(li);
    }
    const chips = el('div', 'sdq-landing__chips');
    for (const [type, label] of [
      ['load_balancer', 'Load Balancer'],
      ['app_server', 'App Server'],
      ['cache_redis', 'Redis'],
      ['sql_db', 'Postgres'],
      ['message_queue', tt('landing.queue')],
    ] as const) {
      const c = el('span', 'sdq-landing__chip');
      c.append(runeIcon(type), document.createTextNode(label));
      chips.append(c);
    }
    const verdict = el('p', 'sdq-landing__verdict');
    verdict.append(document.createTextNode(tt('verdict.PASS')), el('b', undefined, '85'), el('small', undefined, '/100'));
    steps.replaceChildren(
      step(1, 'landing.flow.1', [el('p', undefined, tt('landing.step1.body')), stats]),
      step(2, 'landing.flow.2', [reqs, el('p', undefined, tt('landing.step2.body'))]),
      step(3, 'landing.flow.3', [chips, el('p', undefined, tt('landing.step3.body'))]),
      step(4, 'landing.flow.4', [verdict, el('p', 'sdq-landing__quote', tt('landing.step4.quote')), el('p', undefined, tt('landing.step4.body'))]),
    );
    const fact = (num: string, key: string): HTMLLIElement => {
      const li = el('li');
      const span = el('span');
      richText(span, tt(key).replace('{examples}', failureExamples(getLocale(options.storage))));
      li.append(el('span', 'sdq-landing__num', num), span);
      return li;
    };
    factsList.replaceChildren(
      fact(String(counts.quests), 'landing.facts.quests'),
      fact(String(counts.components), 'landing.facts.components'),
      fact(String(counts.failures), 'landing.facts.failures'),
      fact('2', 'landing.facts.modes'),
      fact('PT/EN', 'landing.facts.locale'),
      fact('BYOK', 'landing.facts.byok'),
    );
  };

  const render = (): void => {
    const loc = getLocale(options.storage);
    enBtn.setAttribute('aria-pressed', String(loc === 'en'));
    ptBtn.setAttribute('aria-pressed', String(loc === 'pt-BR'));
    h1.textContent = tt('landing.title');
    richText(lede, tt('landing.lede'));
    playBtn.textContent = tt('landing.playGuest');
    closeBtn.textContent = tt('landing.playGuest');
    signInBtn.textContent = tt('auth.signIn');
    signInTop.textContent = tt('auth.signIn');
    fine.textContent = tt('landing.fine');
    flowH.textContent = tt('landing.flow.title');
    flowP.textContent = tt('landing.flow.lede');
    factsH.textContent = tt('landing.facts.title');
    closeText.replaceChildren(document.createTextNode(tt('landing.close')), el('small', undefined, tt('landing.closeSub')));
    repo.textContent = tt('library.repoLink');
    made.textContent = tt('landing.madeIn');
    renderSteps();
  };
  render();
  window.addEventListener(LOCALE_CHANGE_EVENT, render);

  /* the live stage loads after first paint: the text and buttons never wait for it */
  let stage: LandingStage | null = null;
  const startStage = (): void => {
    if (!root.isConnected || stage) return;
    stage = mountLandingStage(stageHost, { storage: options.storage });
  };
  if (options.lazyStage === false) {
    startStage();
  } else if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => setTimeout(startStage, 0));
  }


  return {
    root,
    destroy() {
      window.removeEventListener(LOCALE_CHANGE_EVENT, render);
      stage?.destroy();
      root.remove();
    },
  };
}
