import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getMission, MISSION_FIXTURES, type ArchitectureGraph } from '@sdq/shared';
import { setLocale } from '../i18n/locale';
import { renderResultMission } from './result-mission';

const F1 = getMission('url-shortener')!;

function render(graph: ArchitectureGraph): HTMLElement {
  const slot = document.createElement('div');
  document.body.append(slot);
  renderResultMission(slot, {
    mission: F1,
    graph,
    result: { verdict: 'PARTIAL', score: 60 },
    earned: { stars: [], followUps: [] },
    onStar: () => 0,
    onFollowUp: () => 0,
    getLocale: () => 'pt-BR',
  });
  return slot;
}

describe('armadilhas clássicas no resultado', () => {
  beforeEach(() => setLocale('pt-BR'));
  afterEach(() => document.body.replaceChildren());

  it('lists the ficha pitfalls the drawing falls into', () => {
    const slot = render(MISSION_FIXTURES['url-shortener/bad']!);
    const list = slot.querySelector('[data-testid="result-pitfalls"]');
    expect(slot.textContent).toContain('Armadilhas clássicas desta missão');
    expect(list?.textContent).toContain('Esquecer que a carga é de leitura');
  });

  it('shows nothing when the drawing falls into none', () => {
    expect(render(MISSION_FIXTURES['url-shortener/great']!).querySelector('[data-testid="result-pitfalls"]')).toBeNull();
  });
});
