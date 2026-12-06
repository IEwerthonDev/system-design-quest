import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ARCHIVED_PROBLEM_IDS, getMission } from '@sdq/shared';
import { mountEstimatePanel, parseEstimate, withinTolerance } from './estimate-panel';
import { mountPhaseNavigation } from '../session/phase-navigation';
import { advancePhase, createSession, getSession, resetSessionStore } from '../session/session-store';
import { loadProgressState } from '../storage/progress';
import { setLocale } from '../i18n/locale';

const F1 = getMission('url-shortener')!;
const click = (root: ParentNode, id: string): void => root.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!.click();
const type = (root: ParentNode, id: string, value: string): void => {
  root.querySelector<HTMLInputElement>(`[data-testid="estimate-input-${id}"]`)!.value = value;
  click(root, `estimate-check-${id}`);
};

describe('napkin estimate (M-11)', () => {
  let container: HTMLDivElement;
  beforeEach(() => {
    localStorage.clear();
    resetSessionStore();
    setLocale('pt-BR');
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => {
    document.body.replaceChildren();
    setLocale('pt-BR');
  });

  it('accepts answers from ⅓× to 3× of the expected value and nothing outside', () => {
    expect(withinTolerance(1160 / 3, 1160)).toBe(true);
    expect(withinTolerance(1160 * 3, 1160)).toBe(true);
    expect(withinTolerance(1160 / 3 - 1, 1160)).toBe(false);
    expect(withinTolerance(1160 * 3 + 1, 1160)).toBe(false);
    expect(withinTolerance(Number.NaN, 1160)).toBe(false);
  });

  it('reads numbers the way each locale writes them', () => {
    expect(parseEstimate('1.160', 'pt-BR')).toBe(1160);
    expect(parseEstimate('1,160', 'en')).toBe(1160);
    expect(parseEstimate('1,2 mil', 'pt-BR')).toBe(1200);
    expect(parseEstimate('12k', 'en')).toBe(12000);
    expect(parseEstimate('90', 'pt-BR')).toBe(90);
    expect(parseEstimate('muito', 'pt-BR')).toBeNull();
  });

  it('shows the math step by step when the answer is out of range, and does not block', () => {
    let done: unknown = null;
    const panel = mountEstimatePanel(container, { onDone: (o) => (done = o) });
    panel.render(F1);
    type(container, 'writes', '50');
    const q = container.querySelector<HTMLElement>('[data-testid="estimate-q-writes"]')!;
    expect(q.dataset.state).toBe('off');
    const steps = container.querySelectorAll('[data-testid="estimate-steps-writes"] li');
    expect(steps).toHaveLength(F1.estimate[0]!.steps.length);
    expect(steps[1]!.textContent).toContain('86.400');
    click(container, 'estimate-continue');
    expect(done).toMatchObject({ skipped: false, allOk: false });
  });

  it('skipping ("Usar os números prontos") moves on without the estimate XP', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study' });
    click(container, 'briefing-start');
    expect(getSession()?.phase).toBe('estimate');
    expect(container.querySelector<HTMLElement>('[data-testid="estimate-panel"]')!.hidden).toBe(false);
    click(container, 'estimate-skip');
    expect(getSession()?.phase).toBe('requirements');
    expect(container.querySelector<HTMLElement>('[data-testid="estimate-panel"]')!.hidden).toBe(true);
    expect(loadProgressState().quests['url-shortener']?.estimateOk).toBeFalsy();
  });

  it('three answers in range record the estimate event once and go to requirements', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study' });
    click(container, 'briefing-start');
    type(container, 'writes', '1.000');
    type(container, 'reads', '12 mil');
    type(container, 'storage', '100');
    expect(container.querySelector('[data-testid="estimate-score"]')!.textContent).toBe('3 de 3 na faixa');
    click(container, 'estimate-continue');
    expect(getSession()?.phase).toBe('requirements');
    expect(loadProgressState().quests['url-shortener']?.estimateOk).toBe(true);
  });

  it('the guided tutorial nudges with the first step but gives no free XP', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', guidedMode: true });
    click(container, 'briefing-start');
    expect(container.querySelector<HTMLInputElement>('[data-testid="estimate-input-writes"]')!.value).toBe('');
    expect(container.querySelector<HTMLElement>('[data-testid="estimate-nudge-writes"]')!.hidden).toBe(false);
    click(container, 'estimate-continue');
    expect(loadProgressState().quests['url-shortener']?.estimateOk).toBeUndefined();
  });

  it('the guided tutorial still pays XP when the player types every sum right', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', guidedMode: true });
    click(container, 'briefing-start');
    for (const [id, v] of [['writes', '1.200'], ['reads', '12 mil'], ['storage', '90']]) {
      container.querySelector<HTMLInputElement>(`[data-testid="estimate-input-${id}"]`)!.value = v!;
    }
    click(container, 'estimate-continue');
    expect(loadProgressState().quests['url-shortener']?.estimateOk).toBe(true);
  });

  it('archived problems have no estimate: briefing goes straight to requirements', () => {
    createSession(ARCHIVED_PROBLEM_IDS[0]!, 'study');
    expect(advancePhase().phase).toBe('requirements');
  });
});
