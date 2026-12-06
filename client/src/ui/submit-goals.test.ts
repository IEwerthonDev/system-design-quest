import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MISSION_FIXTURES, type ArchitectureGraph, type JudgeResult } from '@sdq/shared';
import { setLocale } from '../i18n/locale';
import { manualClock } from '../mission/manual-clock';
import { toCanvas, withoutCache } from '../mission/test-fixtures';
import { mountPhaseNavigation } from '../session/phase-navigation';
import { resetSessionStore, setGraph } from '../session/session-store';
import { mountSubmitPanel } from './submit-panel';

const GRAPH: ArchitectureGraph = {
  nodes: [{ id: 'app', type: 'app_server', label: 'App', position: { x: 0, y: 0 } }],
  edges: [],
};
const RESULT = { verdict: 'PASS', score: 80 } as JudgeResult;
const q = (root: ParentNode, id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);

describe('Submeter com metas abertas avisa sem bloquear (MISSOES-V2 §2.5)', () => {
  let container: HTMLDivElement;
  beforeEach(() => {
    setLocale('pt-BR');
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => document.body.replaceChildren());

  const mount = (open: string[]) => {
    const submitForJudging = vi.fn().mockResolvedValue(RESULT);
    mountSubmitPanel(container, {
      getGraph: () => GRAPH,
      buildJudgeInput: (graph) => ({ problemId: 'url-shortener', requirements: { functional: [], nonFunctional: [] }, graph, mode: 'study' }),
      onJudgeSuccess: () => undefined,
      submitForJudging,
      getOpenGoals: () => open,
    });
    return submitForJudging;
  };

  it('com 2 metas abertas pergunta "Faltam 2 metas: …" e só envia em "Enviar mesmo assim"', async () => {
    const judge = mount(['Contador compartilhado', 'Segure o pico']);
    q(container, 'submit-button')!.click();
    expect(q(container, 'submit-goals-confirm')?.hidden).toBe(false);
    expect(q(container, 'submit-goals-text')?.textContent).toBe(
      'Faltam 2 metas: Contador compartilhado, Segure o pico. Enviar mesmo assim?',
    );
    expect(judge).not.toHaveBeenCalled();
    q(container, 'submit-goals-send')!.click();
    await vi.waitFor(() => expect(judge).toHaveBeenCalledTimes(1));
    expect(q(container, 'submit-goals-confirm')?.hidden).toBe(true);
  });

  it('"Voltar ao desenho" fecha o aviso sem enviar', () => {
    const judge = mount(['Segure o pico']);
    q(container, 'submit-button')!.click();
    expect(q(container, 'submit-goals-text')?.textContent).toBe('Falta 1 meta: Segure o pico. Enviar mesmo assim?');
    q(container, 'submit-goals-back')!.click();
    expect(q(container, 'submit-goals-confirm')?.hidden).toBe(true);
    expect(judge).not.toHaveBeenCalled();
  });

  it('sem metas abertas envia direto', async () => {
    const judge = mount([]);
    q(container, 'submit-button')!.click();
    expect(q(container, 'submit-goals-confirm')?.hidden).toBe(true);
    await vi.waitFor(() => expect(judge).toHaveBeenCalledTimes(1));
  });

  it('na F1, o aviso lista a meta que falta no desenho', () => {
    localStorage.clear();
    resetSessionStore();
    const clock = manualClock();
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: clock });
    toCanvas(container);
    setGraph(withoutCache(MISSION_FIXTURES['url-shortener/great']!));
    q(container, 'submit-button')!.click();
    expect(q(container, 'submit-goals-text')?.textContent).toBe('Falta 1 meta: Lembrar o que é lido. Enviar mesmo assim?');
  });
});
