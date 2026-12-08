import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getMission } from '@sdq/shared';
import { mountPhaseNavigation } from './phase-navigation';
import { getGraph, getSession, resetSessionStore } from './session-store';
import { manualClock } from '../mission/manual-clock';
import { setLocale } from '../i18n/locale';

const q = (root: ParentNode, id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);

/* AD-114 game feel: a practice mission opens in the drawing; planning is a bonus; interviews keep the old order. */
describe('quick start (AD-114)', () => {
  let container: HTMLDivElement;
  beforeEach(() => {
    localStorage.clear();
    resetSessionStore();
    setLocale('pt-BR');
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => {
    container.remove();
    resetSessionStore();
  });

  it('practice opens straight on the canvas with an empty drawing and the plan bonus card', () => {
    mountPhaseNavigation(container, { problemId: 'rate-limiter', mode: 'study', quickStart: true, missionClock: manualClock() });
    expect(getSession()?.phase).toBe('canvas');
    expect(getGraph().nodes).toHaveLength(0);
    expect(q(container, 'plan-bonus')).not.toBeNull();
    expect(q(container, 'plan-bonus-open')!.textContent).toBe('Planejar agora');
  });

  it('the guided tutorial opens in combat: the naive drawing, already under the horde', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', guidedMode: true, quickStart: true, missionClock: manualClock() });
    expect(getSession()?.phase).toBe('canvas');
    expect(getGraph().nodes.map((n) => n.type)).toEqual(['client_web', 'app_server', 'sql_db']);
    expect(getGraph().simulation?.running).toBe(true);
    expect(getGraph().simulation?.rps).toBe(getMission('url-shortener')!.workload.totalRps);
  });

  it('practice without the guide on the tutorial mission starts empty (no combat)', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', quickStart: true, missionClock: manualClock() });
    expect(getSession()?.phase).toBe('canvas');
    expect(getGraph().nodes).toHaveLength(0);
  });

  it('"Planejar agora" goes back to the sums with the drawing kept, and the plan comes back to the canvas', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', guidedMode: true, quickStart: true, missionClock: manualClock() });
    q(container, 'plan-bonus-open')!.click();
    expect(getSession()?.phase).toBe('estimate');
    q(container, 'estimate-skip')!.click();
    expect(getSession()?.phase).toBe('requirements');
    q(container, 'requirements-advance')!.click();
    if (getSession()?.phase !== 'canvas') q(container, 'requirements-advance')!.click();
    expect(getSession()?.phase).toBe('canvas');
    expect(getGraph().nodes).toHaveLength(3);
  });

  it('interviews keep the classic order and show no plan card', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'interview', quickStart: true, missionClock: manualClock() });
    expect(getSession()?.phase).toBe('briefing');
    expect(q(container, 'plan-bonus')).toBeNull();
  });

  it('a resumed draft is never thrown into combat', () => {
    mountPhaseNavigation(container, {
      problemId: 'url-shortener',
      mode: 'study',
      guidedMode: true,
      quickStart: true,
      missionClock: manualClock(),
      draft: { v: 1, sessionId: 's-1', problemId: 'url-shortener', mode: 'study', phase: 'estimate', requirements: { functional: [], nonFunctional: [] }, graph: { nodes: [], edges: [] }, elapsedMs: 0, savedAt: 0 } as never,
    });
    expect(getSession()?.phase).toBe('estimate');
    expect(getGraph().nodes).toHaveLength(0);
  });
});
