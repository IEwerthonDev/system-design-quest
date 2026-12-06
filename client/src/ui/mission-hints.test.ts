import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MISSION_FIXTURES } from '@sdq/shared';
import { mountPhaseNavigation } from '../session/phase-navigation';
import { resetSessionStore, setGraph } from '../session/session-store';
import { manualClock, type ManualClock } from '../mission/manual-clock';
import { toCanvas, withAppReplicas } from '../mission/test-fixtures';
import { loadProgressState } from '../storage/progress';
import { setLocale } from '../i18n/locale';
import { NUDGE_MS } from './mission-panel';

const GREAT = MISSION_FIXTURES['url-shortener/great']!;

describe('hints in 3 levels, "Mostrar no canvas" and the idle nudge (M-13)', () => {
  let container: HTMLDivElement;
  let clock: ManualClock;
  const q = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const openGoals = (): void => q('problem-tab')!.click();

  beforeEach(() => {
    localStorage.clear();
    resetSessionStore();
    setLocale('pt-BR');
    clock = manualClock();
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => document.body.replaceChildren());

  const start = (mode: 'study' | 'interview' = 'study'): void => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode, missionClock: clock });
    toCanvas(container);
    setGraph(withAppReplicas(GREAT, 2));
    clock.advance(250);
  };

  it('opens one level at a time on the current step, fills {bottleneck} from the drawing, and counts level 3', () => {
    start();
    expect(window.__GAME_STATE__.mission?.currentStepId).toBe('hold');
    expect(q('mission-hint-ask')?.textContent).toBe('Pedir dica (1 de 3)');
    q('mission-hint-ask')!.click();
    expect(q('mission-hint-1')?.textContent).toContain('Qual peça satura primeiro');
    expect(q('mission-hint-2')).toBeNull();
    q('mission-hint-ask')!.click();
    expect(q('mission-hint-2')?.textContent).toContain('o gargalo: App Server.');
    expect(loadProgressState().quests['url-shortener']?.hintL3).toBeFalsy();
    q('mission-hint-ask')!.click();
    expect(q('mission-hint-3')).not.toBeNull();
    expect(q('mission-hint-ask')).toBeNull();
    expect(window.__GAME_STATE__.mission?.hintLevel).toBe(3);
    expect(loadProgressState().quests['url-shortener']?.hintL3).toBe(true);
  });

  it('"Mostrar no canvas" selects the bottleneck node named by the hint', () => {
    start();
    q('mission-hint-ask')!.click();
    expect(q('mission-show-on-canvas')).toBeNull();
    q('mission-hint-ask')!.click();
    q('mission-show-on-canvas')!.click();
    expect(window.__GAME_STATE__.mission?.focus).toBe('node:app');
  });

  it('a school hint opens that school in the Grimório', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: clock });
    toCanvas(container);
    clock.advance(250);
    expect(window.__GAME_STATE__.mission?.currentStepId).toBe('client');
    q('mission-hint-ask')!.click();
    q('mission-hint-ask')!.click();
    q('mission-show-on-canvas')!.click();
    expect(window.__GAME_STATE__.mission?.focus).toBe('school:client');
    expect(q('palette-school-client')?.getAttribute('aria-expanded')).toBe('true');
    expect(q('palette-school-client')?.getAttribute('data-mission-focus')).toBe('true');
  });

  it('after 90 s without changes, with Metas open, the hint button glows once and the grey line shows; a change hides it', () => {
    start();
    openGoals();
    clock.advance(NUDGE_MS - 250 - 1);
    expect(q('mission-nudge')).toBeNull();
    clock.advance(1);
    expect(q('mission-nudge')?.textContent).toBe('Travou? A primeira dica é só uma pergunta.');
    expect(window.__GAME_STATE__.mission?.nudge).toBe(true);
    expect(q('mission-hint-ask')?.dataset.nudge).toBeDefined();
    expect(q('mission-hint-3')).toBeNull();

    setGraph(withAppReplicas(GREAT, 3));
    expect(q('mission-nudge')).toBeNull();
    clock.advance(250 + NUDGE_MS);
    expect(q('mission-nudge')).toBeNull();
  });

  it('never nudges with the panel closed, and never in interview mode (where hints are off too and say so)', () => {
    start();
    clock.advance(NUDGE_MS * 2);
    expect(q('mission-nudge')).toBeNull();
    document.body.replaceChildren();
    resetSessionStore();
    container = document.createElement('div');
    document.body.append(container);
    start('interview');
    openGoals();
    clock.advance(NUDGE_MS * 2);
    expect(q('mission-nudge')).toBeNull();
    expect(q('mission-hint-ask')).toBeNull();
    expect(q('mission-current')).not.toBeNull();
    expect(q('mission-hints-off')?.textContent).toMatch(/sem dicas nem mentor/);
  });
});
