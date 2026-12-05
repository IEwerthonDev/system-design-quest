import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getMission, MISSION_FIXTURES, type ArchitectureGraph } from '@sdq/shared';
import { mountPhaseNavigation } from '../session/phase-navigation';
import { resetSessionStore, setGraph } from '../session/session-store';
import { manualClock, type ManualClock } from './manual-clock';
import { toCanvas } from './test-fixtures';
import { isProblemLibraryUnlocked, loadPreferences } from '../storage/preferences';
import { setLocale } from '../i18n/locale';

const GREAT = MISSION_FIXTURES['url-shortener/great']!;
const F1 = getMission('url-shortener')!;

/** The great design built up one piece at a time, as a player would. */
function upTo(ids: string[]): ArchitectureGraph {
  const keep = new Set(ids);
  const nodes = GREAT.nodes.filter((n) => keep.has(n.id));
  const edges = GREAT.edges.filter((e) => keep.has(e.from) && keep.has(e.to));
  if (keep.has('client') && keep.has('app') && !keep.has('lb')) edges.push({ id: 'e-direct', from: 'client', to: 'app', direction: 'forward' });
  return { ...GREAT, nodes, edges };
}

describe('F1 tutorial through the goals (M-15)', () => {
  let container: HTMLDivElement;
  let clock: ManualClock;
  const q = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  beforeEach(() => {
    localStorage.clear();
    resetSessionStore();
    setLocale('pt-BR');
    clock = manualClock();
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => document.body.replaceChildren());

  it('completes with graph events alone: the current goal walks the 5 goals and the library unlocks at the end', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', guidedMode: true, missionClock: clock });
    toCanvas(container);
    expect(q('guided-overlay')).toBeNull();
    expect(q('hints-panel')).toBeNull();
    expect(window.__GAME_STATE__.guidedStep).toBe('client');
    expect(q('problem-drawer')!.classList.contains('sdq-problem-drawer--open')).toBe(true);
    expect(q('mission-hint-3')?.textContent).toContain(F1.steps[0]!.hints[2].text['pt-BR']);
    expect(q('palette-school-client')!.getAttribute('data-tutorial-target')).toBe('true');

    const seen: (string | null)[] = [];
    for (const ids of [['client'], ['client', 'app', 'db'], ['client', 'lb', 'app', 'db'], ['client', 'lb', 'app', 'cache', 'db']]) {
      setGraph(upTo(ids));
      clock.advance(250);
      seen.push(window.__GAME_STATE__.guidedStep);
      expect(isProblemLibraryUnlocked(loadPreferences())).toBe(window.__GAME_STATE__.guidedStep === null);
    }
    expect(seen[0]).toBe('store');
    expect(seen.at(-1)).toBeNull();
    expect(isProblemLibraryUnlocked(loadPreferences())).toBe(true);
    expect(container.querySelector('[data-tutorial-target]')).toBeNull();
  });
});
