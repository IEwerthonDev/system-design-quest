import {
  getCurse,
  getRelic,
  getRuleset,
  totalXp,
  type ProgressEvent,
  type ProgressOutcome,
  type RunLog,
  type RunResult,
  type RunState,
  type RunSummary,
} from '@sdq/shared';
import { track as defaultTrack, type TrackFn } from '../analytics/track';
import { getLocale } from '../i18n/locale';
import { t } from '../i18n/t';
import { pushProgress } from '../progress/progress-sync';
import {
  boardQueryFor,
  createRogueApi,
  rogueSeedLink,
  type RogueApi,
  type RogueBoardEntry,
  type RogueBoardResult,
  type RogueSubmitResult,
} from '../rogue/rogue-api';
import { claimRogueProgress, provisionalSummary, rogueProgressEvent } from '../rogue/rogue-progress';
import { loadProgressState, recordProgressEvent } from '../storage/progress';
import { uiIcon, type UiGlyph } from '../theme/runes';
import { renderXpBox } from './xp-box';

export interface RogueEndInput {
  /** The finished run (`status === 'ended'`). */
  state: RunState;
  /** The command log that produced it; it is what goes to the server. */
  log: RunLog;
  /** Public nickname of the signed-in player, to mark their row on the ranking. */
  nickname?: string | null;
}

export interface RogueEndActions {
  onPlayAgain(): void;
  onBoard(): void;
}

export type ShareOutcome = 'shared' | 'copied' | 'failed';

export interface RogueEndDeps {
  api?: RogueApi;
  /** Records the progress event and returns the outcome; null when storage fails. */
  recordProgress?: (event: ProgressEvent) => ProgressOutcome | null;
  totalXp?: () => number;
  origin?: string;
  now?: () => Date;
  share?: (url: string, text: string) => Promise<ShareOutcome>;
  track?: TrackFn;
}

export type VerifyState = 'pending' | 'verified' | 'unverified' | 'rejected';

export interface RogueEndSnapshot {
  provisionalScore: number;
  serverScore: number | null;
  verify: VerifyState;
  submit: RogueSubmitResult | null;
  board: RogueBoardResult | null;
  xpGained: number | null;
}

export interface RogueEndHandle {
  root: HTMLElement;
  /** Resolves once the server answered (or failed) and the ranking loaded (or failed). */
  settled: Promise<RogueEndSnapshot>;
  destroy(): void;
}

const BOARD_ROWS = 10;

function injectStyles(): void {
  if (document.getElementById('sdq-rogue-end-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-rogue-end-styles';
  style.textContent = `
    .sdq-rend { display: grid; grid-template-rows: auto 1fr auto; min-height: 100dvh; background: var(--g-abyss); color: var(--g-bone); font-family: var(--g-font-body); }
    .sdq-rend * { box-sizing: border-box; }
    .sdq-rend h1, .sdq-rend h2, .sdq-rend p, .sdq-rend ol, .sdq-rend ul { margin: 0; }
    .sdq-rend__bar { display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 0 16px 0 8px; background: var(--g-crypt); border-bottom: 1px solid var(--g-line-iron); }
    .sdq-rend__bar b { display: block; font: 700 17px/1.15 var(--g-font-body); }
    .sdq-rend__bar small { font: 500 13px var(--g-font-body); color: var(--g-dust); }
    .sdq-rend__icon-btn { width: var(--g-touch); height: var(--g-touch); display: inline-grid; place-items: center; padding: 0; background: none; border: 1px solid transparent; border-radius: var(--g-r-ctl); color: var(--g-ash); cursor: pointer; }
    .sdq-rend__icon-btn:hover { color: var(--g-bone); border-color: var(--g-line-iron); background: var(--g-stone); }
    .sdq-rend__icon-btn svg { width: 22px; height: 22px; }
    .sdq-rend__main { width: min(1240px, 100% - 48px); margin: 0 auto; padding: 28px 0 24px; display: grid; grid-template-columns: minmax(0, 1fr) 400px; gap: 20px 32px; align-content: start; }
    .sdq-rend__run { display: grid; gap: 20px; align-content: start; min-width: 0; }
    .sdq-rend__aside { display: grid; gap: 16px; align-content: start; min-width: 0; }
    .sdq-rend__seal { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 16px; align-items: center; }
    .sdq-rend__sigil { grid-row: span 2; width: 64px; height: 64px; display: grid; place-items: center; border-radius: 50%; background: var(--g-crypt); border: 1px solid var(--rc, var(--g-line-rune)); color: var(--rc, var(--g-bone)); }
    .sdq-rend__sigil svg { width: 34px; height: 34px; }
    .sdq-rend[data-result='victory'] { --rc: var(--g-unique); }
    .sdq-rend[data-result='cashout'] { --rc: var(--g-arcane); }
    .sdq-rend[data-result='broken'] { --rc: var(--g-hot); }
    .sdq-rend__badge { justify-self: start; font: 700 15px var(--g-font-body); color: var(--rc); }
    .sdq-rend__seal h1 { font: 700 40px/1.05 var(--g-font-display); text-wrap: balance; }
    .sdq-rend__score { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 24px; align-items: end; padding: 18px 20px; background: var(--g-crypt); border: 1px solid var(--g-line-iron); border-radius: var(--g-r-panel); }
    .sdq-rend__score-label { grid-column: 1 / -1; font: 500 14px var(--g-font-body); color: var(--g-dust); }
    .sdq-rend__score-value { font: 600 56px/1 var(--g-font-mono); color: var(--g-bone); font-variant-numeric: tabular-nums; }
    .sdq-rend__score[data-verify='verified'] .sdq-rend__score-value { color: var(--g-unique); }
    .sdq-rend__math { font: 500 15px var(--g-font-body); color: var(--g-ash); padding-bottom: 6px; }
    .sdq-rend__verify { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-top: 10px; padding-top: 12px; border-top: 1px solid var(--g-line-iron); font-size: 15px; line-height: 1.4; color: var(--g-ash); }
    .sdq-rend__verify svg { width: 20px; height: 20px; flex: none; }
    .sdq-rend__verify-text { flex: 1 1 260px; min-width: 0; }
    .sdq-rend__verify-text b { display: block; font-weight: 700; color: var(--g-bone); }
    .sdq-rend__score[data-verify='verified'] .sdq-rend__verify svg { color: var(--g-ok); }
    .sdq-rend__score[data-verify='unverified'] .sdq-rend__verify svg { color: var(--g-warn); }
    .sdq-rend__score[data-verify='rejected'] .sdq-rend__verify svg { color: var(--g-hot); }
    .sdq-rend__section { display: grid; gap: 10px; }
    .sdq-rend__section h2 { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; font: 700 17px/1.2 var(--g-font-body); }
    .sdq-rend__section h2 small { font: 500 14px var(--g-font-body); color: var(--g-ash); }
    .sdq-rend__rounds { list-style: none; padding: 0; display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 6px; }
    .sdq-rend__rounds li { display: grid; gap: 2px; justify-items: center; padding: 8px 0 6px; border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl); font: 500 13px var(--g-font-body); color: var(--g-dust); }
    .sdq-rend__rounds li .n { font: 600 13px var(--g-font-mono); color: var(--g-bone); }
    .sdq-rend__rounds li[data-state='clean'] { border-color: color-mix(in srgb, var(--g-ok) 55%, transparent); }
    .sdq-rend__rounds li[data-state='clean'] .w { color: var(--g-ok); }
    .sdq-rend__rounds li[data-state='wounded'] { border-color: color-mix(in srgb, var(--g-hot) 60%, transparent); background: var(--g-hot-night); }
    .sdq-rend__rounds li[data-state='wounded'] .w { color: var(--g-hot); }
    .sdq-rend__rounds li[data-state='unplayed'] { border-style: dashed; }
    .sdq-rend__pair { display: grid; grid-template-columns: 1fr 1fr; gap: 20px 32px; }
    .sdq-rend__chips { list-style: none; padding: 0; display: flex; flex-wrap: wrap; gap: 8px; }
    .sdq-rend__chips li { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 4px 10px; border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl); background: var(--g-crypt); font-size: 14px; color: var(--g-bone); }
    .sdq-rend__chips li small { font: 500 13px var(--g-font-mono); color: var(--g-ash); }
    .sdq-rend__chips li svg { width: 16px; height: 16px; color: var(--g-ash); }
    .sdq-rend__empty { font-size: 14px; color: var(--g-dust); }
    .sdq-rend__seed { font: 500 14px var(--g-font-mono); color: var(--g-ash); }
    .sdq-rend__panel { display: grid; gap: 12px; padding: 16px 18px; background: var(--g-crypt); border: 1px solid var(--g-line-iron); border-radius: var(--g-r-panel); }
    .sdq-rend__panel h2 { font: 700 17px/1.2 var(--g-font-body); }
    .sdq-rend__note { font-size: 14px; line-height: 1.4; color: var(--g-ash); }
    .sdq-rend__note[data-tone='you'] { color: var(--g-bone); font-weight: 700; }
    .sdq-rend__board { list-style: none; padding: 0; display: grid; gap: 2px; }
    .sdq-rend__board li { display: grid; grid-template-columns: 32px minmax(0, 1fr) auto; gap: 2px 10px; align-items: baseline; padding: 6px 8px; border-radius: var(--g-r-ctl); }
    .sdq-rend__board li:nth-child(odd) { background: var(--g-stone); }
    .sdq-rend__board li[data-you='true'] { background: var(--g-arcane-night); outline: 1px solid var(--g-arcane); }
    .sdq-rend__board .pos { font: 600 14px var(--g-font-mono); color: var(--g-dust); text-align: right; }
    .sdq-rend__board .who { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; }
    .sdq-rend__board .who em { font-style: normal; font-size: 13px; color: var(--g-arcane-hi); margin-left: 6px; }
    .sdq-rend__board .pts { font: 600 15px var(--g-font-mono); font-variant-numeric: tabular-nums; }
    .sdq-rend__board .meta { grid-column: 2 / -1; font-size: 13px; color: var(--g-dust); }
    .sdq-rend__foot { position: sticky; bottom: 0; display: flex; align-items: center; gap: 12px; padding: 12px 24px calc(12px + env(safe-area-inset-bottom)); background: var(--g-crypt); border-top: 1px solid var(--g-line-iron); }
    .sdq-rend__status { flex: 1; min-width: 0; font-size: 14px; color: var(--g-ash); overflow-wrap: anywhere; }
    .sdq-rend__foot .sdq-btn svg { width: 18px; height: 18px; }
    .sdq-rend__foot .sdq-btn--primary { min-width: 220px; }
    .sdq-rend .sdq-btn:focus-visible, .sdq-rend__icon-btn:focus-visible { outline: none; box-shadow: var(--g-focus); }
    @media (max-width: 1100px) {
      .sdq-rend__main { grid-template-columns: minmax(0, 1fr) 340px; gap: 20px 24px; }
      .sdq-rend__pair { grid-template-columns: 1fr; }
    }
    @media (max-width: 900px) {
      .sdq-rend__bar { padding: 0 12px 0 4px; }
      .sdq-rend__main { grid-template-columns: 1fr; width: calc(100% - 24px); padding: 16px 0 12px; gap: 16px; }
      .sdq-rend__run, .sdq-rend__aside { display: contents; }
      .sdq-rend__seal { order: 1; } .sdq-rend__score { order: 2; } .sdq-rend__panel--board { order: 3; }
      .sdq-rend__section--rounds { order: 4; } .sdq-rend__pair { order: 5; } .sdq-rend__seed { order: 6; } .sdq-rend__panel--xp { order: 7; }
      .sdq-rend__seal { gap: 4px 12px; }
      .sdq-rend__sigil { width: 52px; height: 52px; } .sdq-rend__sigil svg { width: 28px; height: 28px; }
      .sdq-rend__seal h1 { font-size: 30px; }
      .sdq-rend__score { padding: 14px; gap: 4px 16px; }
      .sdq-rend__score-value { font-size: 44px; }
      .sdq-rend__math { font-size: 14px; }
      .sdq-rend__rounds { grid-template-columns: repeat(5, minmax(0, 1fr)); }
      .sdq-rend__foot { flex-wrap: wrap; gap: 8px; padding: 10px 12px calc(10px + env(safe-area-inset-bottom)); }
      .sdq-rend__status { order: 3; flex-basis: 100%; }
      .sdq-rend__foot .sdq-btn--primary { order: 0; flex-basis: 100%; }
      .sdq-rend__foot .sdq-btn:not(.sdq-btn--primary) { flex: 1 1 0; }
    }
    @media (orientation: landscape) and (max-height: 500px) {
      .sdq-rend__run, .sdq-rend__aside { display: grid; }
      .sdq-rend__bar { min-height: 44px; padding: 0 max(12px, env(safe-area-inset-right)) 0 max(4px, env(safe-area-inset-left)); }
      .sdq-rend__bar > div { display: flex; align-items: baseline; gap: 8px; }
      .sdq-rend__main { grid-template-columns: minmax(0, 1fr) minmax(0, 300px); width: auto; margin: 0 max(12px, env(safe-area-inset-right)) 0 max(12px, env(safe-area-inset-left)); padding: 10px 0; gap: 12px 16px; }
      .sdq-rend__run { gap: 12px; }
      .sdq-rend__seal h1 { font-size: 24px; }
      .sdq-rend__sigil { width: 44px; height: 44px; } .sdq-rend__sigil svg { width: 24px; height: 24px; }
      .sdq-rend__score { padding: 10px 12px; }
      .sdq-rend__score-value { font-size: 36px; }
      .sdq-rend__verify { margin-top: 6px; padding-top: 8px; font-size: 14px; }
      .sdq-rend__rounds { grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 4px; }
      .sdq-rend__rounds li { padding: 4px 0; }
      .sdq-rend__rounds li .w { display: none; }
      .sdq-rend__pair { grid-template-columns: 1fr 1fr; gap: 12px; }
      .sdq-rend__panel { padding: 10px 12px; gap: 8px; }
      .sdq-rend__foot { flex-wrap: nowrap; padding: 8px max(12px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); }
      .sdq-rend__status { order: 0; flex-basis: auto; }
      .sdq-rend__foot .sdq-btn--primary { order: 2; flex-basis: auto; min-width: 200px; }
      .sdq-rend__foot .sdq-btn:not(.sdq-btn--primary) { flex: none; }
    }
  `;
  document.head.append(style);
}

function fmt(n: number): string {
  return new Intl.NumberFormat(getLocale() === 'en' ? 'en-US' : 'pt-BR').format(n);
}

function fill(key: string, vars: Record<string, string | number>): string {
  let out = t(key);
  for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, typeof v === 'number' ? fmt(v) : v);
  return out;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function button(label: string, variant: 'primary' | 'secondary' | 'ghost', icon: UiGlyph | null, testId: string): HTMLButtonElement {
  const b = el('button', variant === 'primary' ? 'sdq-btn sdq-btn--primary' : variant === 'ghost' ? 'sdq-btn sdq-btn--ghost' : 'sdq-btn');
  b.type = 'button';
  b.dataset.testid = testId;
  if (icon) b.append(uiIcon(icon));
  b.append(document.createTextNode(label));
  return b;
}

const RESULT_GLYPH: Record<RunResult, UiGlyph> = { victory: 'crown', cashout: 'coin', broken: 'skull' };

function localizedName(def: { namePt: string; nameEn: string } | undefined, fallback: string): string {
  if (!def) return fallback;
  return getLocale() === 'en' ? def.nameEn : def.namePt;
}

async function defaultShare(url: string, text: string): Promise<ShareOutcome> {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (nav?.share) {
    try {
      await nav.share({ url, text });
      return 'shared';
    } catch {
      /* cancelled or unsupported payload: fall back to copying */
    }
  }
  try {
    if (!nav?.clipboard?.writeText) return 'failed';
    await nav.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}

function defaultRecord(event: ProgressEvent): ProgressOutcome | null {
  try {
    const outcome = recordProgressEvent(event);
    pushProgress(outcome.state);
    return outcome;
  } catch {
    return null;
  }
}

function defaultTotal(): number {
  try {
    return totalXp(loadProgressState());
  } catch {
    return 0;
  }
}

function verifyStateOf(res: RogueSubmitResult): VerifyState {
  if (res.status === 'verified') return 'verified';
  if (res.status === 'rejected' || res.status === 'tooLarge') return 'rejected';
  return 'unverified';
}

function verifyText(res: RogueSubmitResult | null, provisional: number): { lead: string; detail: string | null } {
  if (!res) return { lead: t('rogueEnd.verify.pending'), detail: null };
  switch (res.status) {
    case 'verified':
      return { lead: t('rogueEnd.verify.ok'), detail: res.score !== provisional ? fill('rogueEnd.verify.diff', { local: provisional }) : null };
    case 'unauthenticated':
      return { lead: t('rogueEnd.verify.signin'), detail: null };
    case 'rateLimited':
      return { lead: fill('rogueEnd.verify.rateLimited', { min: String(Math.max(1, Math.ceil(res.retryAfterSec / 60))) }), detail: null };
    case 'tooLarge':
      return { lead: t('rogueEnd.verify.tooLarge'), detail: null };
    case 'rejected':
      return { lead: res.code === 'RETIRED_RULES' ? t('rogueEnd.verify.retired') : fill('rogueEnd.verify.rejected', { code: res.code }), detail: null };
    case 'unavailable':
      return { lead: t('rogueEnd.verify.unavailable'), detail: null };
    default:
      return { lead: t('rogueEnd.verify.network'), detail: null };
  }
}

/** The player's row: the server rank places them even when the CDN still serves the board from before the submission. */
export function boardWithPlayer(entries: RogueBoardEntry[], submit: RogueSubmitResult | null, nickname: string | null | undefined, mine: RogueBoardEntry): { rows: RogueBoardEntry[]; you: number | null } {
  if (!submit || submit.status !== 'verified' || !submit.official || submit.rank == null || !nickname) return { rows: entries, you: null };
  const at = entries.findIndex((e) => e.nickname === nickname);
  if (at >= 0) return { rows: entries, you: at };
  const rows = [...entries];
  const index = Math.min(submit.rank - 1, rows.length);
  rows.splice(index, 0, { ...mine, nickname });
  return { rows, you: index };
}

/**
 * Ultimato end screen (design §11.1 item 5, RG-06.4, RG-09 client side, RG-10). Shows the provisional
 * score worked out by replaying the log here, sends the log to `/api/rogue`, swaps in the server score
 * when it answers, loads the ranking, records the progress event once and renders the XP box.
 */
export function renderRogueEnd(host: HTMLElement, input: RogueEndInput, actions: RogueEndActions, deps: RogueEndDeps = {}): RogueEndHandle {
  injectStyles();
  const { state, log, nickname } = input;
  const api = deps.api ?? createRogueApi();
  const emit = deps.track ?? defaultTrack;
  const now = deps.now ?? (() => new Date());
  const origin = deps.origin ?? (typeof location !== 'undefined' ? location.origin : '');
  const rules = getRuleset(state.rules);
  const summary: RunSummary =
    provisionalSummary(state, log) ??
    ({ score: state.finalScore ?? 0, result: state.result ?? 'broken', rounds: state.rounds.length, clean: 0, wounded: 0, curses: [], relics: [], chosenCurses: [], boonsOffered: [], boonsPicked: [], boonSkips: 0 } satisfies RunSummary);
  const provisional = summary.score;
  const lastRound = state.rounds.length || state.round;

  const snapshot: RogueEndSnapshot = { provisionalScore: provisional, serverScore: null, verify: 'pending', submit: null, board: null, xpGained: null };
  let alive = true;

  const root = el('section', 'sdq-rend');
  root.dataset.testid = 'rogue-end';
  root.dataset.result = summary.result;
  root.setAttribute('aria-labelledby', 'sdq-rend-title');

  const bar = el('header', 'sdq-rend__bar');
  const back = el('button', 'sdq-rend__icon-btn');
  back.type = 'button';
  back.dataset.testid = 'rogue-end-back';
  back.setAttribute('aria-label', t('rogueEnd.actions.board'));
  back.title = t('rogueEnd.actions.board');
  back.append(uiIcon('back'));
  const titles = el('div');
  titles.append(
    el('b', undefined, state.mode === 'daily' ? t('rogueEnd.title.daily') : fill('rogueEnd.title.free', { seed: String(state.seed) })),
    el('small', undefined, t('rogueEnd.subtitle')),
  );
  bar.append(back, titles);

  const main = el('div', 'sdq-rend__main');
  const run = el('div', 'sdq-rend__run');
  const aside = el('aside', 'sdq-rend__aside');

  const seal = el('div', 'sdq-rend__seal');
  const sigil = el('span', 'sdq-rend__sigil');
  sigil.append(uiIcon(RESULT_GLYPH[summary.result]));
  const badge = el('span', 'sdq-rend__badge', t(`rogueEnd.badge.${summary.result}`));
  const h1 = el('h1', undefined, fill(`rogueEnd.result.${summary.result}`, { round: String(lastRound) }));
  h1.id = 'sdq-rend-title';
  seal.append(sigil, h1, badge);

  const score = el('div', 'sdq-rend__score');
  score.dataset.testid = 'rogue-end-score';
  score.dataset.verify = 'pending';
  const scoreValue = el('span', 'sdq-rend__score-value', fmt(provisional));
  scoreValue.dataset.testid = 'rogue-end-score-value';
  const math = el('span', 'sdq-rend__math', fill(`rogueEnd.math.${summary.result}`, { spoils: state.spoils }));
  const verify = el('div', 'sdq-rend__verify');
  verify.setAttribute('role', 'status');
  verify.setAttribute('aria-live', 'polite');
  verify.dataset.testid = 'rogue-end-verify';
  score.append(el('span', 'sdq-rend__score-label', t('rogueEnd.scoreLabel')), scoreValue, math, verify);

  const roundsSec = el('div', 'sdq-rend__section sdq-rend__section--rounds');
  const roundsHead = el('h2', undefined, t('rogueEnd.rounds.title'));
  roundsHead.append(el('small', undefined, fill('rogueEnd.rounds.summary', { clean: summary.clean, wounded: summary.wounded })));
  const rounds = el('ol', 'sdq-rend__rounds');
  rounds.dataset.testid = 'rogue-end-rounds';
  const total = rules?.rounds ?? 10;
  for (let n = 1; n <= total; n++) {
    const rec = state.rounds.find((r) => r.round === n);
    const kind = rec ? rec.wave.outcome : 'unplayed';
    const word = t(`rogueEnd.rounds.${kind}`);
    const li = el('li');
    li.dataset.state = kind;
    li.setAttribute('aria-label', fill('rogueEnd.rounds.cell', { n: String(n), state: word }));
    const num = el('span', 'n', String(n));
    const w = el('span', 'w', rec ? word : '–');
    num.setAttribute('aria-hidden', 'true');
    w.setAttribute('aria-hidden', 'true');
    li.append(num, w);
    rounds.append(li);
  }
  roundsSec.append(roundsHead, rounds);

  const pair = el('div', 'sdq-rend__pair');
  const curseSec = el('div', 'sdq-rend__section');
  curseSec.append(el('h2', undefined, t('rogueEnd.curses.title')));
  if (state.curses.length === 0) curseSec.append(el('p', 'sdq-rend__empty', t('rogueEnd.curses.none')));
  else {
    const list = el('ul', 'sdq-rend__chips');
    list.dataset.testid = 'rogue-end-curses';
    for (const c of state.curses) {
      const li = el('li');
      li.append(uiIcon('chain-broken'), document.createTextNode(localizedName(getCurse(c.curseId), c.curseId)), el('small', undefined, fill('rogueEnd.curses.tier', { tier: String(c.tier) })));
      list.append(li);
    }
    curseSec.append(list);
  }
  const relicSec = el('div', 'sdq-rend__section');
  relicSec.append(el('h2', undefined, t('rogueEnd.relics.title')));
  if (state.relics.length === 0) relicSec.append(el('p', 'sdq-rend__empty', t('rogueEnd.relics.none')));
  else {
    const list = el('ul', 'sdq-rend__chips');
    list.dataset.testid = 'rogue-end-relics';
    for (const r of state.relics) {
      const li = el('li');
      li.append(uiIcon('seal'), document.createTextNode(localizedName(getRelic(r.relicId), r.relicId)));
      list.append(li);
    }
    relicSec.append(list);
  }
  pair.append(curseSec, relicSec);

  const seedLine = el(
    'p',
    'sdq-rend__seed',
    state.mode === 'daily' && state.dailyDate ? fill('rogueEnd.seedDaily', { date: state.dailyDate, rules: state.rules }) : fill('rogueEnd.seed', { seed: String(state.seed), rules: state.rules }),
  );
  seedLine.dataset.testid = 'rogue-end-seed';
  run.append(seal, score, roundsSec, pair, seedLine);

  const boardPanel = el('section', 'sdq-rend__panel sdq-rend__panel--board');
  boardPanel.dataset.testid = 'rogue-end-board';
  const query = boardQueryFor(state);
  const boardTitle = el('h2', undefined, query.board === 'daily' ? fill('rogueEnd.board.daily', { date: query.date }) : t('rogueEnd.board.seed'));
  const boardNote = el('p', 'sdq-rend__note');
  boardNote.dataset.testid = 'rogue-end-board-note';
  const boardBody = el('div');
  boardBody.append(el('p', 'sdq-rend__note', t('rogueEnd.board.loading')));
  boardPanel.append(boardTitle, boardNote, boardBody);

  const xpPanel = el('section', 'sdq-rend__panel sdq-rend__panel--xp');
  xpPanel.dataset.testid = 'rogue-end-xp';
  const xpHost = el('div');
  xpPanel.append(el('h2', undefined, t('rogueEnd.xp.title')), xpHost);
  run.append(xpPanel);
  aside.append(boardPanel);
  main.append(run, aside);

  const foot = el('footer', 'sdq-rend__foot');
  const status = el('p', 'sdq-rend__status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.dataset.testid = 'rogue-end-status';
  const boardBtn = button(t('rogueEnd.actions.board'), 'ghost', null, 'rogue-end-board-btn');
  const shareBtn = button(t('rogueEnd.actions.share'), 'secondary', 'share', 'rogue-end-share');
  const againBtn = button(t('rogueEnd.actions.again'), 'primary', 'play', 'rogue-end-again');
  foot.append(status, boardBtn, shareBtn, againBtn);

  root.append(bar, main, foot);
  host.replaceChildren(root);

  back.addEventListener('click', () => actions.onBoard());
  boardBtn.addEventListener('click', () => actions.onBoard());
  againBtn.addEventListener('click', () => actions.onPlayAgain());
  shareBtn.addEventListener('click', () => {
    const url = rogueSeedLink(origin, state);
    const text = fill('rogueEnd.share.text', { score: snapshot.serverScore ?? provisional });
    void (deps.share ?? defaultShare)(url, text).then((outcome) => {
      if (!alive) return;
      status.textContent = outcome === 'copied' ? t('rogueEnd.share.copied') : outcome === 'failed' ? fill('rogueEnd.share.failed', { url }) : '';
    });
  });

  if (claimRogueProgress(log)) {
    const outcome = (deps.recordProgress ?? defaultRecord)(rogueProgressEvent(state, summary, now().toISOString()));
    if (outcome) {
      snapshot.xpGained = outcome.xpGained;
      renderXpBox(xpHost, outcome, (deps.totalXp ?? defaultTotal)(), { rogue: { cleanRounds: summary.clean, woundedRounds: summary.wounded } });
    }
  }
  if (snapshot.xpGained == null) xpPanel.hidden = true;

  const mine: RogueBoardEntry = { nickname: nickname ?? '', score: provisional, result: summary.result, rounds: summary.rounds, wounded: summary.wounded, createdAt: now().toISOString() };

  const paintVerify = (): void => {
    const res = snapshot.submit;
    score.dataset.verify = snapshot.verify;
    scoreValue.textContent = fmt(snapshot.serverScore ?? provisional);
    const { lead, detail } = verifyText(res, provisional);
    const icon: UiGlyph = snapshot.verify === 'verified' ? 'check' : snapshot.verify === 'pending' ? 'hourglass' : snapshot.verify === 'rejected' ? 'close' : 'eye';
    const text = el('span', 'sdq-rend__verify-text');
    text.append(document.createTextNode(lead));
    if (detail) text.append(el('b', undefined, detail));
    verify.replaceChildren(uiIcon(icon), text);
    if (res && (res.status === 'network' || res.status === 'unavailable')) {
      const retry = button(t('rogueEnd.verify.retry'), 'secondary', 'undo', 'rogue-end-retry');
      retry.addEventListener('click', () => void submit());
      verify.append(retry);
    }
  };

  const paintBoard = (): void => {
    const res = snapshot.board;
    const sub = snapshot.submit;
    if (sub?.status === 'verified' && sub.official && sub.rank != null) {
      boardNote.dataset.tone = 'you';
      boardNote.textContent = fill('rogueEnd.board.position', { rank: String(sub.rank) });
    } else if (sub?.status === 'verified' && !sub.official) {
      boardNote.dataset.tone = '';
      boardNote.textContent = t('rogueEnd.board.practice');
    } else if (sub && sub.status !== 'verified') {
      boardNote.dataset.tone = '';
      boardNote.textContent = t('rogueEnd.board.unranked');
    } else {
      boardNote.textContent = '';
    }
    boardNote.hidden = boardNote.textContent === '';
    if (!res) return;
    if (!res.ok) {
      boardBody.replaceChildren(el('p', 'sdq-rend__note', t('rogueEnd.board.error')));
      return;
    }
    const { rows, you } = boardWithPlayer(res.entries, sub, nickname, mine);
    if (rows.length === 0) {
      boardBody.replaceChildren(el('p', 'sdq-rend__note', t('rogueEnd.board.empty')));
      return;
    }
    const list = el('ol', 'sdq-rend__board');
    const shown = rows.slice(0, BOARD_ROWS).map((e, i) => ({ e, i }));
    if (you != null && you >= BOARD_ROWS) shown.push({ e: rows[you]!, i: you });
    for (const { e, i } of shown) {
      const li = el('li');
      li.dataset.you = String(i === you);
      const who = el('span', 'who', e.nickname);
      if (i === you) who.append(el('em', undefined, t('rogueEnd.board.you')));
      li.append(el('span', 'pos', String(i + 1)), who, el('span', 'pts', fmt(e.score)), el('span', 'meta', `${t(`rogueEnd.badge.${e.result}`)} · ${fill('rogueEnd.board.rowRounds', { rounds: String(e.rounds), wounded: String(e.wounded) })}`));
      list.append(li);
    }
    boardBody.replaceChildren(list);
  };

  const loadBoard = async (): Promise<void> => {
    let res: RogueBoardResult;
    try {
      res = await api.board(query);
    } catch {
      res = { ok: false, status: 'network' };
    }
    if (!alive) return;
    snapshot.board = res;
    paintBoard();
  };

  const submit = async (): Promise<void> => {
    snapshot.submit = null;
    snapshot.verify = 'pending';
    paintVerify();
    let res: RogueSubmitResult;
    try {
      res = await api.submit({ ...log, clientScore: provisional });
    } catch {
      res = { status: 'network' };
    }
    if (!alive) return;
    snapshot.submit = res;
    snapshot.verify = verifyStateOf(res);
    snapshot.serverScore = res.status === 'verified' ? res.score : null;
    emit('rogue_submit', { status: res.status === 'verified' ? 'ok' : res.status === 'rejected' || res.status === 'tooLarge' ? 'rejected' : 'error', code: res.status === 'rejected' ? res.code : res.status });
    paintVerify();
    paintBoard();
    if (res.status === 'verified') await loadBoard();
  };

  paintVerify();
  paintBoard();
  const settled = submit()
    .then(() => (snapshot.board ? undefined : loadBoard()))
    .then(() => ({ ...snapshot }));

  return {
    root,
    settled,
    destroy() {
      alive = false;
      root.remove();
    },
  };
}
