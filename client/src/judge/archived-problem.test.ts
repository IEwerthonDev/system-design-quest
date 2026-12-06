import { afterEach, describe, expect, it, vi } from 'vitest';
import { ARCHIVED_PROBLEM_IDS, type ArchitectureGraph } from '@sdq/shared';
import { JudgeApiError, submitForJudging } from './judge-api';
import { mountSubmitPanel } from '../ui/submit-panel';
import { setLocale } from '../i18n/locale';

const graph: ArchitectureGraph = {
  nodes: [{ id: 'a', type: 'app_server', label: 'App', position: { x: 0, y: 0 } }],
  edges: [],
};
const archivedResponse = () =>
  new Response(JSON.stringify({ error: 'Archived problem', code: 'ARCHIVED_PROBLEM' }), { status: 400, headers: { 'Content-Type': 'application/json' } });

describe('archived mission refused by the judge (400 ARCHIVED_PROBLEM)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    setLocale('pt-BR');
  });

  it('turns the refusal into a friendly read-only message', async () => {
    const fetchFn = vi.fn().mockResolvedValue(archivedResponse());
    const err = await submitForJudging(
      { problemId: ARCHIVED_PROBLEM_IDS[0]!, requirements: { functional: [], nonFunctional: [] }, graph, mode: 'study' },
      () => undefined,
      { fetchFn, stepIntervalMs: 1_000_000 },
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(JudgeApiError);
    expect((err as JudgeApiError).code).toBe('archived_problem');
    expect((err as JudgeApiError).message).toContain('saiu do jogo');
    expect((err as JudgeApiError).message).not.toContain('ARCHIVED_PROBLEM');
  });

  it('the submit bar shows it in place, with no retry button and no judging overlay', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const panel = mountSubmitPanel(container, {
      getGraph: () => graph,
      buildJudgeInput: (g) => ({ problemId: ARCHIVED_PROBLEM_IDS[0]!, requirements: { functional: [], nonFunctional: [] }, graph: g, mode: 'study' }),
      onJudgeSuccess: vi.fn(),
      submitForJudging: vi.fn().mockRejectedValue(new JudgeApiError('Esta missão está no Arquivo', 'archived_problem')),
    });
    const result = await panel.submit();
    expect(result.success).toBe(false);
    const error = container.querySelector<HTMLElement>('[data-testid="submit-error"]')!;
    expect(error.hidden).toBe(false);
    expect(error.textContent).toContain('Arquivo');
    expect(document.querySelector('.sdq-judging-error--visible')).toBeNull();
    expect(panel.isJudging()).toBe(false);
  });
});
