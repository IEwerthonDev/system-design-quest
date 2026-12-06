import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyProgress, getMission, MISSION_FIXTURES, withMissionWorkload, type ProgressState } from '@sdq/shared';
import { dailyDiagnosis } from './daily-diagnosis';
import { mountDiagnosisCheck } from './diagnosis-check';

function sealedF1(): ProgressState {
  const state = emptyProgress();
  state.quests['url-shortener'] = { problemId: 'url-shortener', bestScore: 90, bestVerdict: 'PASS', bestXp: 100, updatedAt: '2026-12-01T00:00:00.000Z', modes: [], locales: [], sealed: true };
  return state;
}

describe('Diagnóstico do dia: conferir o conserto no Laboratório', () => {
  afterEach(() => document.body.replaceChildren());

  it('the broken drawing shows "still broken" with the reading that fails, and no XP', () => {
    const d = dailyDiagnosis(sealedF1(), new Date('2026-12-06T12:00:00Z'));
    const onFixed = vi.fn(() => ({ xp: 10, streak: 1 }));
    const ui = mountDiagnosisCheck(document.body, { diagnosis: d, getGraph: () => d.graph, onFixed, getLocale: () => 'pt-BR' });
    (ui.root.querySelector('[data-testid="diagnosis-check-btn"]') as HTMLButtonElement).click();
    expect(ui.root.dataset.state).toBe('broken');
    const result = ui.root.querySelector('[data-testid="diagnosis-result"]')!;
    expect(result.textContent).toContain('Ainda quebra');
    expect(result.querySelectorAll('li').length).toBeGreaterThan(0);
    expect(onFixed).not.toHaveBeenCalled();
  });

  it('a fixed drawing says what the fault was, gives the XP and shows the streak', () => {
    const d = dailyDiagnosis(sealedF1(), new Date('2026-12-06T12:00:00Z'));
    const mission = getMission(d.missionId)!;
    const fixed = withMissionWorkload(MISSION_FIXTURES[`${d.missionId}/${d.base}`]!, mission.workload);
    const onFixed = vi.fn(() => ({ xp: 10, streak: 3 }));
    const ui = mountDiagnosisCheck(document.body, { diagnosis: d, getGraph: () => fixed, onFixed, getLocale: () => 'pt-BR' });
    expect(ui.check()).toBe(true);
    expect(onFixed).toHaveBeenCalledWith(d.date);
    const result = ui.root.querySelector('[data-testid="diagnosis-result"]')!;
    expect(result.textContent).toContain('Consertado');
    expect(result.textContent).toContain('+10 XP');
    expect(result.textContent).toContain('A falha era');
    expect(ui.root.querySelector('[data-testid="diagnosis-streak"]')?.textContent).toContain('3 dias');
  });
});
