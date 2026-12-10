import { shareFindingTexts, type SharedDesign, type ShareVerdict } from '@sdq/shared';
import { getLocale } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { getGameState } from '../test-hook';

/** CSS do bloco do veredito (entra no estilo do painel do link). */
export const SHARED_VERDICT_CSS = `
    .sg-verdict { border-top: 1px solid var(--g-line-iron, #3a3046); padding-top: var(--g-s3, 12px); display: flex; flex-direction: column; gap: var(--g-s2, 8px); }
    .sg-verdict__head {
      display: flex; align-items: center; gap: var(--g-s2, 8px); width: 100%; min-height: 44px; padding: 4px 0; box-sizing: border-box;
      border: 0; background: none; color: inherit; text-align: left; font: inherit; cursor: pointer;
    }
    .sg-verdict__head:focus-visible { outline: 2px solid var(--g-arcane, #c493ea); outline-offset: 2px; }
    .sg-verdict__judge {
      flex: none; padding: 2px 6px; border: 1px solid var(--g-line-gold, #6e5a33); border-radius: var(--g-r-ctl, 2px);
      color: var(--g-bone); font: 600 12px/1.4 var(--g-font-mono, monospace); text-transform: uppercase; letter-spacing: .04em;
    }
    .sg-verdict__summary { flex: 1; min-width: 0; font: 600 15px/1.3 var(--g-font-body); overflow-wrap: anywhere; }
    .sg-verdict__count { white-space: nowrap; }
    .sg-verdict__n { font: 700 17px/1 var(--g-font-mono); font-variant-numeric: tabular-nums slashed-zero; color: var(--g-bone); }
    .sg-verdict__n[data-tone="ok"] { color: var(--g-ok, #7bd88f); }
    .sg-verdict__n[data-tone="warn"] { color: var(--g-warn, #f0b85a); }
    .sg-verdict__n[data-tone="hot"] { color: var(--g-hot, #ff6b6b); }
    .sg-verdict[data-status="PASS"] .sg-verdict__summary { color: var(--g-ok, #7bd88f); }
    .sg-verdict[data-status="FAIL"] .sg-verdict__summary { color: var(--g-hot, #ff6b6b); }
    .sg-verdict__chev { flex: none; color: var(--g-ash); font-size: 14px; }
    .sg-verdict[data-expanded="true"] .sg-verdict__chev { transform: rotate(180deg); }
    .sg-verdict__body[hidden] { display: none; }
    .sg-verdict__body { display: flex; flex-direction: column; gap: var(--g-s2, 8px); }
    .sg-verdict__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--g-s2, 8px); }
    .sg-verdict__finding {
      display: flex; flex-direction: column; gap: 2px; width: 100%; min-height: 44px; box-sizing: border-box; padding: 8px 10px;
      border: 1px solid var(--g-line-iron, #3a3046); border-left: 3px solid var(--g-warn, #ff9f43); border-radius: var(--g-r-ctl, 2px);
      background: transparent; color: var(--g-bone); text-align: left; font: 500 14px/1.4 var(--g-font-body);
    }
    .sg-verdict__finding[data-severity="blocker"] { border-left-color: var(--g-hot, #ff6b6b); }
    button.sg-verdict__finding { cursor: pointer; }
    button.sg-verdict__finding:hover { border-color: var(--g-line-rune, #5a4a6e); }
    button.sg-verdict__finding:focus-visible { outline: 2px solid var(--g-arcane, #c493ea); outline-offset: 2px; }
    .sg-verdict__finding[aria-pressed="true"] { background: rgba(255, 159, 67, .08); border-color: var(--g-warn, #ff9f43); }
    .sg-verdict__sev { color: var(--g-dust); font: 600 12px/1.3 var(--g-font-mono, monospace); text-transform: uppercase; }
    .sg-verdict__title { font-weight: 700; }
    .sg-verdict__why { color: var(--g-ash); }
    .sg-verdict__empty, .sg-verdict__foot { margin: 0; color: var(--g-ash); font-size: 13px; }
`;

export interface SharedVerdictOptions {
  design: SharedDesign;
  verdict: ShareVerdict;
  /** Começa recolhido (celular): uma linha que abre ao tocar. */
  collapsed: boolean;
  /** Destaca as peças do achado (vazio = tira o destaque). */
  onFlag(nodeIds: readonly string[]): void;
  /** O bloco abriu ou fechou: o painel mudou de altura e o desenho precisa ser enquadrado de novo. */
  onResize(): void;
}

export interface SharedVerdictBlock {
  root: HTMLElement;
  setExpanded(expanded: boolean): void;
}

function plural(n: number, one: string, many: string): string {
  return tReplace(n === 1 ? one : many, { n });
}

/** A linha do veredito: missão com nota, status e selo; Laboratório só o diagnóstico (sem metas, sem nota). */
export function verdictSummary(verdict: ShareVerdict): string {
  if (verdict.kind === 'mission' && verdict.score != null && verdict.status) {
    const seal = t(verdict.seal ? 'shareVerdict.sealed' : 'shareVerdict.unsealed');
    return `${verdict.score}/100 · ${t(`verdict.${verdict.status}`)} · ${seal}`;
  }
  const graves = plural(verdict.blockers, 'shareVerdict.blockers.one', 'shareVerdict.blockers.many');
  const avisos = plural(verdict.majors, 'shareVerdict.majors.one', 'shareVerdict.majors.many');
  return tReplace('shareVerdict.lab', { graves, avisos });
}

const MARK = '\u0000';

/** Uma contagem como "<b>0</b> problemas graves": o número em fonte mono, com tom pela gravidade. */
function countPart(n: number, one: string, many: string, tone: 'hot' | 'warn'): HTMLElement {
  const frag = document.createElement('span');
  frag.className = 'sg-verdict__count';
  const [before = '', after = ''] = tReplace(n === 1 ? one : many, { n: MARK }).split(MARK);
  const num = document.createElement('b');
  num.className = 'sg-verdict__n';
  num.dataset.tone = n === 0 ? 'ok' : tone;
  num.textContent = String(n);
  frag.append(before, num, after);
  return frag;
}

/** Preenche a linha do veredito com os números destacados; o texto corrido fica igual ao `verdictSummary`. */
export function fillVerdictSummary(el: HTMLElement, verdict: ShareVerdict): void {
  if (verdict.kind === 'mission' && verdict.score != null && verdict.status) {
    const num = document.createElement('b');
    num.className = 'sg-verdict__n';
    num.textContent = `${verdict.score}/100`;
    const seal = t(verdict.seal ? 'shareVerdict.sealed' : 'shareVerdict.unsealed');
    el.replaceChildren(num, ` · ${t(`verdict.${verdict.status}`)} · ${seal}`);
    return;
  }
  const [before = '', middle = '', after = ''] = tReplace('shareVerdict.lab', { graves: MARK, avisos: MARK }).split(MARK);
  el.replaceChildren(
    before,
    countPart(verdict.blockers, 'shareVerdict.blockers.one', 'shareVerdict.blockers.many', 'hot'),
    middle,
    countPart(verdict.majors, 'shareVerdict.majors.one', 'shareVerdict.majors.many', 'warn'),
    after,
  );
}

let blockCounter = 0;

/**
 * Bloco do veredito na página do link (AD-135): "Juiz v2", a linha do veredito e os achados com os textos
 * humanos da AD-133 no idioma de quem vê. Nada de IA: o veredito veio pronto do servidor.
 */
export function mountSharedVerdict(options: SharedVerdictOptions): SharedVerdictBlock {
  const { design, verdict } = options;
  const locale = getLocale() === 'en' ? 'en' : 'pt-BR';
  blockCounter += 1;
  const bodyId = `sg-verdict-body-${blockCounter}`;

  const root = document.createElement('section');
  root.className = 'sg-verdict';
  root.setAttribute('data-testid', 'shared-verdict');
  root.setAttribute('aria-label', t('shareVerdict.region'));
  root.dataset.kind = verdict.kind;
  if (verdict.status) root.dataset.status = verdict.status;

  const head = document.createElement('button');
  head.type = 'button';
  head.className = 'sg-verdict__head';
  head.setAttribute('data-testid', 'shared-verdict-toggle');
  head.setAttribute('aria-controls', bodyId);
  const judge = document.createElement('span');
  judge.className = 'sg-verdict__judge';
  judge.textContent = tReplace('shareVerdict.judge', { v: verdict.judgeVersion });
  const summary = document.createElement('span');
  summary.className = 'sg-verdict__summary';
  summary.setAttribute('data-testid', 'shared-verdict-summary');
  fillVerdictSummary(summary, verdict);
  const chev = document.createElement('span');
  chev.className = 'sg-verdict__chev';
  chev.setAttribute('aria-hidden', 'true');
  chev.textContent = '▾';
  head.append(judge, summary, chev);

  const body = document.createElement('div');
  body.className = 'sg-verdict__body';
  body.id = bodyId;

  const texts = shareFindingTexts(design.problemId, design.graph, verdict.findings.map((f) => f.code), locale);
  const findingEls: HTMLElement[] = [];
  let flagged: string | null = null;
  const publish = (expanded: boolean): void => {
    getGameState().sharedVerdict = {
      kind: verdict.kind,
      ...(verdict.score != null ? { score: verdict.score } : {}),
      ...(verdict.status ? { status: verdict.status } : {}),
      ...(verdict.seal != null ? { seal: verdict.seal } : {}),
      blockers: verdict.blockers,
      majors: verdict.majors,
      codes: verdict.findings.map((f) => f.code),
      expanded,
      flagged,
    };
  };

  if (verdict.findings.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'sg-verdict__empty';
    empty.textContent = t('shareVerdict.none');
    body.append(empty);
  } else {
    const list = document.createElement('ol');
    list.className = 'sg-verdict__list';
    verdict.findings.forEach((finding, i) => {
      const text = texts[i];
      const li = document.createElement('li');
      const el = finding.nodeIds.length > 0 ? document.createElement('button') : document.createElement('div');
      el.className = 'sg-verdict__finding';
      el.setAttribute('data-testid', 'shared-verdict-finding');
      el.dataset.code = finding.code;
      el.dataset.severity = finding.severity;
      const sev = document.createElement('span');
      sev.className = 'sg-verdict__sev';
      sev.textContent = t(finding.severity === 'blocker' ? 'shareVerdict.sev.blocker' : 'shareVerdict.sev.major');
      const title = document.createElement('span');
      title.className = 'sg-verdict__title';
      title.textContent = text?.title ?? t('shareVerdict.unknown');
      el.append(sev, title);
      if (text?.why) {
        const why = document.createElement('span');
        why.className = 'sg-verdict__why';
        why.textContent = text.why;
        el.append(why);
      }
      if (el instanceof HTMLButtonElement) {
        el.type = 'button';
        el.setAttribute('aria-pressed', 'false');
        el.addEventListener('click', () => {
          flagged = flagged === finding.code ? null : finding.code;
          for (const other of findingEls) other.setAttribute('aria-pressed', String(other.dataset.code === flagged && other instanceof HTMLButtonElement));
          options.onFlag(flagged ? finding.nodeIds : []);
          publish(root.dataset.expanded === 'true');
        });
      }
      findingEls.push(el);
      li.append(el);
      list.append(li);
    });
    body.append(list);
  }
  const foot = document.createElement('p');
  foot.className = 'sg-verdict__foot';
  foot.textContent = t('shareVerdict.foot');
  body.append(foot);
  root.append(head, body);

  const setExpanded = (expanded: boolean): void => {
    body.hidden = !expanded;
    head.setAttribute('aria-expanded', String(expanded));
    root.dataset.expanded = String(expanded);
    publish(expanded);
  };
  head.addEventListener('click', () => {
    const next = root.dataset.expanded !== 'true';
    setExpanded(next);
    if (!next && flagged) {
      flagged = null;
      for (const other of findingEls) if (other instanceof HTMLButtonElement) other.setAttribute('aria-pressed', 'false');
      options.onFlag([]);
      publish(false);
    }
    options.onResize();
  });
  setExpanded(!options.collapsed);
  return { root, setExpanded };
}
