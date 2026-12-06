import type { EstimateFact, Locale, Mission, MissionLoadFacts } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';

function fmt(n: number, locale: Locale): string {
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: 1 }).format(n);
}

function injectStyles(): void {
  if (document.getElementById('sdq-mission-load-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-mission-load-styles';
  style.textContent = `
    .sdq-mload { display: grid; gap: 10px; color: var(--g-bone); font: 400 14px/1.45 var(--g-font-body); }
    .sdq-mload__big { margin: 0; font: 700 20px var(--g-font-mono); font-variant-numeric: tabular-nums; }
    .sdq-mload__small { margin: 0; color: var(--g-ash); font-variant-numeric: tabular-nums; }
    .sdq-mload__note { margin: 0; color: var(--g-dust); font-size: 13px; }
    .sdq-mload h4 { margin: 6px 0 0; font: 700 14px var(--g-font-body); color: var(--g-ash); }
    .sdq-mload ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    .sdq-mload li { padding: 8px 10px; border-radius: var(--g-r-ctl, 4px); background: var(--g-stone); display: grid; gap: 2px; }
    .sdq-mload li b { font: 600 14px var(--g-font-body); }
    .sdq-mload__guess { font-variant-numeric: tabular-nums; color: var(--g-ash); }
    .sdq-mload__guess[data-ok="true"] em { color: var(--g-ok); font-style: normal; }
    .sdq-mload__guess[data-ok="false"] em { color: var(--g-warn); font-style: normal; }
    .sdq-mload__drawing { color: var(--g-bone); }
    .sdq-mload__drawing[data-short="true"] { color: var(--g-warn); }
  `;
  document.head.append(style);
}

function estimateRow(mission: Mission, fact: EstimateFact, locale: Locale): HTMLLIElement {
  const q = mission.estimate.find((e) => e.id === fact.id)!;
  const li = document.createElement('li');
  li.setAttribute('data-testid', `mission-load-estimate-${fact.id}`);
  const prompt = document.createElement('b');
  prompt.textContent = tReplace('load.answer', { answer: fmt(fact.answer, locale), unit: q.unit[locale] });
  const guess = document.createElement('span');
  guess.className = 'sdq-mload__guess';
  if (fact.guess == null) {
    guess.textContent = t('load.noGuess');
  } else {
    guess.dataset.ok = String(fact.ok);
    const em = document.createElement('em');
    em.textContent = t(fact.ok ? 'load.guessOk' : 'load.guessOff');
    guess.append(document.createTextNode(`${tReplace('load.guess', { guess: fmt(fact.guess, locale) })} · `), em);
  }
  li.append(prompt, guess);
  if (fact.feedsWorkload) {
    const feeds = document.createElement('span');
    feeds.className = 'sdq-mload__small';
    feeds.textContent = t(`load.feeds.${fact.feedsWorkload}`);
    li.append(feeds);
  }
  if (fact.drawing) {
    const reference = fact.guess ?? fact.answer;
    const drawing = document.createElement('span');
    drawing.className = 'sdq-mload__drawing';
    drawing.setAttribute('data-testid', `mission-load-drawing-${fact.id}`);
    drawing.dataset.short = String(fact.drawing.value < reference);
    const key = `load.drawing.${fact.drawing.kind}${fact.guess == null ? 'NoGuess' : ''}`;
    drawing.textContent = tReplace(key, { guess: fmt(reference, locale), value: fmt(Math.round(fact.drawing.value), locale) });
    li.append(drawing);
  }
  return li;
}

/** "Carga da missão" (C4/F2): the mission's numbers, read-only, with the player's sums next to them. */
export function renderMissionLoadCard(host: HTMLElement, mission: Mission, facts: MissionLoadFacts, locale: Locale): void {
  injectStyles();
  const card = document.createElement('div');
  card.className = 'sdq-mload';
  card.setAttribute('data-testid', 'mission-load');
  const big = document.createElement('p');
  big.className = 'sdq-mload__big';
  big.setAttribute('data-testid', 'mission-load-rps');
  big.textContent = tReplace('load.rps', { rps: `${fmt(facts.totalRps, locale)} RPS`, read: fmt(facts.readRatio, locale) });
  const parts: HTMLElement[] = [big];
  if (facts.connections) {
    const conn = document.createElement('p');
    conn.className = 'sdq-mload__small';
    conn.textContent = tReplace('load.connections', { n: fmt(facts.connections, locale) });
    parts.push(conn);
  }
  const note = document.createElement('p');
  note.className = 'sdq-mload__note';
  note.textContent = t('load.note');
  parts.push(note);
  if (facts.estimates.length > 0) {
    const h = document.createElement('h4');
    h.textContent = t('load.estimates');
    const list = document.createElement('ul');
    for (const fact of facts.estimates) list.append(estimateRow(mission, fact, locale));
    parts.push(h, list);
  }
  card.append(...parts);
  host.replaceChildren(card);
}
